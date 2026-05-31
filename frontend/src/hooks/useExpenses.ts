import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import type { Expense, ExpensePayer, ExpenseDebtor } from "../domain/types";

export type ExpenseWithDetails = Expense & {
  payers: ExpensePayer[];
  debtors: ExpenseDebtor[];
};

export function useExpenses(groupId: string): ExpenseWithDetails[] | undefined {
  return useLiveQuery(async () => {
    const expenses = await db.expenses
      .where({ group_id: groupId })
      .filter((e) => !e.deleted_at)
      .toArray();

    const result: ExpenseWithDetails[] = [];
    for (const e of expenses) {
      const payers = await db.expense_payers.where({ expense_id: e.id }).toArray();
      const debtors = await db.expense_debtors.where({ expense_id: e.id }).toArray();
      result.push({ ...e, payers, debtors });
    }
    return result;
  }, [groupId]);
}
