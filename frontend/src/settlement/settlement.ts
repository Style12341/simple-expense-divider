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

  // Compute what the settlement SHOULD be from current balances
  const computed: SettlementTransaction[] = [];
  for (const [currency, balMap] of Object.entries(currencyBalances)) {
    const txs = greedySettlement(balMap, currency, groupId);
    computed.push(...txs);
  }

  // Merge with existing transactions to preserve paid status and IDs
  const existing = await db.settlement_transactions.where({ group_id: groupId }).toArray();
  const existingByKey = new Map<string, SettlementTransaction>();
  const duplicateIds: string[] = [];
  for (const tx of existing) {
    const key = `${tx.from_person_id}|${tx.to_person_id}|${tx.currency}`;
    if (existingByKey.has(key)) {
      // Duplicate detected — mark the older one for deletion
      const prev = existingByKey.get(key)!;
      duplicateIds.push(prev.created_at < tx.created_at ? prev.id : tx.id);
      if (prev.created_at < tx.created_at) {
        existingByKey.set(key, tx); // keep newer
      }
    } else {
      existingByKey.set(key, tx);
    }
  }

  const merged: SettlementTransaction[] = [];
  const usedKeys = new Set<string>();

  for (const newTx of computed) {
    const key = `${newTx.from_person_id}|${newTx.to_person_id}|${newTx.currency}`;
    usedKeys.add(key);
    const existingTx = existingByKey.get(key);
    if (existingTx) {
      // Preserve existing ID and paid status if amount matches
      if (existingTx.amount === newTx.amount && existingTx.status === "paid") {
        merged.push({ ...newTx, id: existingTx.id, status: "paid", paid_at: existingTx.paid_at });
      } else if (existingTx.status === "paid" && existingTx.amount !== newTx.amount) {
        // Amount changed — keep as pending with new amount
        merged.push({ ...newTx, id: existingTx.id, status: "pending", paid_at: undefined });
      } else {
        merged.push({ ...newTx, id: existingTx.id });
      }
    } else {
      merged.push(newTx);
    }
  }

  // Remove transactions that no longer exist in the computed settlement
  const toDelete = existing.filter((tx) => {
    const key = `${tx.from_person_id}|${tx.to_person_id}|${tx.currency}`;
    return !usedKeys.has(key) || duplicateIds.includes(tx.id);
  });

  await db.transaction("rw", [db.settlement_transactions], async () => {
    if (toDelete.length > 0) {
      await db.settlement_transactions.bulkDelete(toDelete.map((t) => t.id));
    }
    if (merged.length > 0) {
      await db.settlement_transactions.bulkPut(merged);
    }
  });

  return merged;
}

export async function markSettlementPaid(transactionId: string): Promise<void> {
  await db.settlement_transactions.update(transactionId, {
    status: "paid",
    paid_at: nowISO(),
  });
}
