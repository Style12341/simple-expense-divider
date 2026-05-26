import { db } from "../db/database";

export async function computeBalances(groupId: string): Promise<Record<string, Record<string, number>>> {
  const expenses = await db.expenses.where({ group_id: groupId }).filter((e) => !e.deleted_at).toArray();
  const manualPayments = await db.manual_payments.where({ group_id: groupId }).filter((p) => !p.deleted_at).toArray();
  const balances: Record<string, Record<string, number>> = {};

  for (const exp of expenses) {
    const payers = await db.expense_payers.where({ expense_id: exp.id }).toArray();
    const debtors = await db.expense_debtors.where({ expense_id: exp.id }).toArray();
    const currency = exp.currency;

    for (const payer of payers) {
      if (!balances[payer.person_id]) balances[payer.person_id] = {};
      const curBal = balances[payer.person_id];
      if (!curBal) continue;
      if (!curBal[currency]) curBal[currency] = 0;
      curBal[currency] += payer.amount_paid;
    }

    for (const debtor of debtors) {
      if (!balances[debtor.person_id]) balances[debtor.person_id] = {};
      const curBal = balances[debtor.person_id];
      if (!curBal) continue;
      if (!curBal[currency]) curBal[currency] = 0;
      curBal[currency] -= debtor.amount_owed;
    }
  }

  // Factor in manual payments: payer's debt decreases, receiver's claim decreases
  for (const mp of manualPayments) {
    if (!balances[mp.from_person_id]) balances[mp.from_person_id] = {};
    if (!balances[mp.from_person_id]![mp.currency]) balances[mp.from_person_id]![mp.currency] = 0;
    balances[mp.from_person_id]![mp.currency]! += mp.amount;

    if (!balances[mp.to_person_id]) balances[mp.to_person_id] = {};
    if (!balances[mp.to_person_id]![mp.currency]) balances[mp.to_person_id]![mp.currency] = 0;
    balances[mp.to_person_id]![mp.currency]! -= mp.amount;
  }

  return balances;
}

export async function getBalanceList(groupId: string): Promise<{ person_id: string; currency: string; balance: number }[]> {
  const balances = await computeBalances(groupId);
  const result: { person_id: string; currency: string; balance: number }[] = [];
  for (const [personId, currencies] of Object.entries(balances)) {
    for (const [currency, balance] of Object.entries(currencies)) {
      if (balance !== 0) result.push({ person_id: personId, currency, balance });
    }
  }
  return result;
}
