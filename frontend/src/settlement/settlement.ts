import { db } from "../db/database";
import { generateId, nowISO } from "../app/device";
import { computeBalances } from "./balances";
import type { SettlementTransaction, ManualPayment } from "../domain/types";

export function greedySettlement(
  balances: Map<string, number>,
  currency: string,
  groupId: string,
): SettlementTransaction[] {
  const creditors: { id: string; amount: number }[] = [];
  const debtors: { id: string; amount: number }[] = [];

  for (const [personId, balance] of balances.entries()) {
    if (balance > 0) creditors.push({ id: personId, amount: balance });
    else if (balance < 0) debtors.push({ id: personId, amount: -balance });
  }

  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const now = nowISO();
  const transactions: SettlementTransaction[] = [];
  let ci = 0;
  let di = 0;

  while (ci < creditors.length && di < debtors.length) {
    const creditor = creditors[ci];
    const debtor = debtors[di];
    if (!creditor || !debtor) break;
    const amount = Math.min(creditor.amount, debtor.amount);

    transactions.push({
      id: generateId(),
      group_id: groupId,
      from_person_id: debtor.id,
      to_person_id: creditor.id,
      amount,
      currency,
      created_at: now,
    });

    creditor.amount -= amount;
    debtor.amount -= amount;
    if (creditor.amount === 0) ci++;
    if (debtor.amount === 0) di++;
  }

  return transactions;
}

/** Compute settlement from (expenses + manual payments) and save. Always wipes and recomputes. */
export async function computeAndSaveSettlement(groupId: string): Promise<SettlementTransaction[]> {
  const balances = await computeBalances(groupId);
  const currencyBalances: Record<string, Map<string, number>> = {};

  for (const [personId, currencies] of Object.entries(balances)) {
    for (const [currency, balance] of Object.entries(currencies)) {
      if (!currencyBalances[currency]) currencyBalances[currency] = new Map();
      currencyBalances[currency]!.set(personId, balance);
    }
  }

  const allTransactions: SettlementTransaction[] = [];
  for (const [currency, balMap] of Object.entries(currencyBalances)) {
    const txs = greedySettlement(balMap, currency, groupId);
    allTransactions.push(...txs);
  }

  // Settlement is purely computed — wipe and recreate every time
  await db.transaction("rw", [db.settlement_transactions], async () => {
    await db.settlement_transactions.where({ group_id: groupId }).delete();
    if (allTransactions.length > 0) {
      await db.settlement_transactions.bulkPut(allTransactions);
    }
  });

  return allTransactions;
}

/** Record a manual payment between two people. This IS the "mark as paid" action. */
export async function createManualPayment(params: {
  groupId: string;
  fromPersonId: string;
  toPersonId: string;
  amount: number;
  currency: string;
  date?: string;
  notes?: string;
}): Promise<ManualPayment> {
  const now = nowISO();
  const payment: ManualPayment = {
    id: generateId(),
    group_id: params.groupId,
    from_person_id: params.fromPersonId,
    to_person_id: params.toPersonId,
    amount: params.amount,
    currency: params.currency,
    date: params.date ?? now.slice(0, 10),
    notes: params.notes,
    created_at: now,
    updated_at: now,
    sync_status: "pending",
  };

  await db.manual_payments.put(payment);

  // Recompute settlement after recording payment
  await computeAndSaveSettlement(params.groupId);

  return payment;
}

/** Delete a manual payment and recalculate */
export async function deleteManualPayment(paymentId: string, groupId: string): Promise<void> {
  await db.manual_payments.update(paymentId, {
    deleted_at: nowISO(),
    updated_at: nowISO(),
  });
  await computeAndSaveSettlement(groupId);
}

/** Get manual payments for a group */
export async function getManualPayments(groupId: string): Promise<ManualPayment[]> {
  return db.manual_payments.where({ group_id: groupId }).filter((p) => !p.deleted_at).toArray();
}
