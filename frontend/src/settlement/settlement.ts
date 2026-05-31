import { db } from "../db/database";
import { generateId, nowISO } from "../app/device";
import { computeBalances } from "./balances";
import type { SettlementTransaction, ManualPayment } from "../domain/types";

/** DP threshold: groups with ≤ MAX_DP_PEOPLE non-zero balances use exact DP minimization */
const MAX_DP_PEOPLE = 18;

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

/**
 * Compute the minimum number of settlement transactions using subset DP.
 *
 * Algorithm:
 * 1. Filter to non-zero balances, index them 0..n-1 as a bitmask.
 * 2. For each subset (mask), compute its total sum.
 *    If sum == 0, we can settle this subset internally with (popcount(mask) - 1) transactions.
 * 3. DP[mask] = max number of zero-sum disjoint subsets that partition `mask`.
 *    dp[mask] = max over submask s.t. sum(submask)==0 of (1 + dp[mask ^ submask])
 * 4. Minimum transactions = n - dp[fullMask].
 * 5. Reconstruct: trace back DP to find the partition, then for each zero-sum subset
 *    build a chain of transactions (person 0→1, 1→2, ...).
 */
export function exactDPSettlement(
  balances: Map<string, number>,
  currency: string,
  groupId: string,
): SettlementTransaction[] {
  // Filter to non-zero entries and build index mapping
  const entries: { id: string; balance: number }[] = [];
  for (const [id, bal] of balances.entries()) {
    if (bal !== 0) entries.push({ id, balance: bal });
  }

  const n = entries.length;
  if (n === 0) return [];
  if (n > MAX_DP_PEOPLE) return greedySettlement(balances, currency, groupId);

  const totalMasks = 1 << n;
  const sum = new Array<number>(totalMasks).fill(0);

  // Precompute sum for every subset
  for (let mask = 1; mask < totalMasks; mask++) {
    // Find lowest set bit to compute incrementally
    const lsb = mask & -mask;
    const bit = Math.floor(Math.log2(lsb));
    sum[mask] = (sum[mask ^ lsb] ?? 0) + entries[bit]!.balance;
  }

  // dp[mask] = max # of zero-sum subsets
  const dp = new Array<number>(totalMasks).fill(0);

  for (let mask = 1; mask < totalMasks; mask++) {
    // Iterate over submasks of mask
    for (let sub = mask; sub > 0; sub = (sub - 1) & mask) {
      if (sum[sub] === 0) {
        const dpVal = dp[mask ^ sub] ?? 0;
        const val = 1 + dpVal;
        const curDp = dp[mask] ?? 0;
        if (val > curDp) dp[mask] = val;
      }
    }
  }

  const fullMask = totalMasks - 1;
  const maxGroups = dp[fullMask];
  if (maxGroups === undefined || maxGroups === 0) return greedySettlement(balances, currency, groupId);

  // Reconstruct the partition
  const groups: number[][] = [];
  let remaining = fullMask;
  while (remaining > 0) {
    let found = false;
    for (let sub = remaining; sub > 0; sub = (sub - 1) & remaining) {
      if (sum[sub] === 0 && dp[remaining] === 1 + (dp[remaining ^ sub] ?? 0)) {
        // Extract the people in this subset
        const group: number[] = [];
        for (let i = 0; i < n; i++) {
          if (sub & (1 << i)) group.push(i);
        }
        groups.push(group);
        remaining ^= sub;
        found = true;
        break;
      }
    }
    if (!found) break; // fallback
  }

  // Build transactions: within each zero-sum group, settle with a chain
  const now = nowISO();
  const transactions: SettlementTransaction[] = [];

  for (const group of groups) {
    if (group.length <= 1) continue;

    // Compute running balance for the chain
    const running: { idx: number; bal: number }[] = group.map((i) => ({ idx: i, bal: entries[i]!.balance }));

    // Chain settlement: each person settles with the next
    for (let i = 0; i < running.length - 1; i++) {
      const from = running[i]!;
      const to = running[i + 1]!;

      if (from.bal < 0) {
        // from owes money — they pay to next
        const amt = Math.min(-from.bal, to.bal > 0 ? to.bal : to.bal > 0 ? to.bal : 0);
        if (amt > 0) {
          transactions.push({
            id: generateId(),
            group_id: groupId,
            from_person_id: entries[from.idx]!.id,
            to_person_id: entries[to.idx]!.id,
            amount: amt,
            currency,
            created_at: now,
          });
          from.bal += amt;
          to.bal -= amt;
        }
      }
      if (from.bal > 0) {
        // from is owed money — next pays to from
        const amt = Math.min(from.bal, to.bal < 0 ? -to.bal : 0);
        if (amt > 0) {
          transactions.push({
            id: generateId(),
            group_id: groupId,
            from_person_id: entries[to.idx]!.id,
            to_person_id: entries[from.idx]!.id,
            amount: amt,
            currency,
            created_at: now,
          });
          from.bal -= amt;
          to.bal += amt;
        }
      }
    }
  }

  // Verify: all balances should now be zero. If not, fall back to greedy.
  const finalBalances = new Map<string, number>();
  for (const e of entries) finalBalances.set(e.id, e.balance);
  for (const tx of transactions) {
    finalBalances.set(tx.from_person_id, (finalBalances.get(tx.from_person_id) ?? 0) + tx.amount);
    finalBalances.set(tx.to_person_id, (finalBalances.get(tx.to_person_id) ?? 0) - tx.amount);
  }
  for (const [, bal] of finalBalances) {
    if (bal !== 0) return greedySettlement(balances, currency, groupId);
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
    // Count non-zero people for this currency
    let nonZeroCount = 0;
    for (const [, bal] of balMap) {
      if (bal !== 0) nonZeroCount++;
    }
    const txs = nonZeroCount <= MAX_DP_PEOPLE
      ? exactDPSettlement(balMap, currency, groupId)
      : greedySettlement(balMap, currency, groupId);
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
