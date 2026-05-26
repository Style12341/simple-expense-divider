import { db } from "../db/database";
import { generateId, nowISO } from "../app/device";
import { computeBalances } from "./balances";
import type { SettlementTransaction } from "../domain/types";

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
      status: "pending",
      created_at: now,
      sync_status: "pending",
    });

    creditor.amount -= amount;
    debtor.amount -= amount;
    if (creditor.amount === 0) ci++;
    if (debtor.amount === 0) di++;
  }

  return transactions;
}

export async function computeAndSaveSettlement(groupId: string): Promise<SettlementTransaction[]> {
  const balances = await computeBalances(groupId);
  const currencyBalances: Record<string, Map<string, number>> = {};

  for (const [personId, currencies] of Object.entries(balances)) {
    for (const [currency, balance] of Object.entries(currencies)) {
      if (!currencyBalances[currency]) currencyBalances[currency] = new Map();
      currencyBalances[currency]!.set(personId, balance);
    }
  }

  await db.settlement_transactions.where({ group_id: groupId }).delete();

  const allTransactions: SettlementTransaction[] = [];
  for (const [currency, balMap] of Object.entries(currencyBalances)) {
    const txs = greedySettlement(balMap, currency, groupId);
    allTransactions.push(...txs);
  }

  if (allTransactions.length > 0) {
    await db.settlement_transactions.bulkPut(allTransactions);
  }

  return allTransactions;
}

export async function markSettlementPaid(transactionId: string): Promise<void> {
  await db.settlement_transactions.update(transactionId, {
    status: "paid",
    paid_at: nowISO(),
  });
}
