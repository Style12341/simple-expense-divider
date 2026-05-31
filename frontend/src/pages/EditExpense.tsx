import { useParams, useNavigate, Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { updateExpense, deleteExpense, getDeviceId } from "../db/expense-crud";
import { ExpenseForm } from "../components/ExpenseForm";
import { usePeople } from "../hooks/usePeople";
import type { ExpenseInput, ExpenseItemInput } from "../domain/schemas";

export default function EditExpense() {
  const { groupId, expenseId } = useParams<{ groupId: string; expenseId: string }>();
  const navigate = useNavigate();

  const group = useLiveQuery(() => db.groups.get(groupId ?? ""), [groupId]);
  const expense = useLiveQuery(() => db.expenses.get(expenseId ?? ""), [expenseId]);
  const people = usePeople(groupId ?? "");

  const currentPayers = useLiveQuery(() => db.expense_payers.where({ expense_id: expenseId ?? "" }).toArray(), [expenseId]);
  const currentDebtors = useLiveQuery(() => db.expense_debtors.where({ expense_id: expenseId ?? "" }).toArray(), [expenseId]);
  // Load items for itemized expenses
  const currentItems = useLiveQuery(async () => {
    if (!expenseId) return [];
    const items = await db.expense_items.where({ expense_id: expenseId }).filter((i) => !i.deleted_at).toArray();
    const result = [];
    for (const item of items) {
      const debtors = await db.expense_item_debtors.where({ expense_item_id: item.id }).toArray();
      result.push({
        id: item.id,
        description: item.description,
        amount: item.amount,
        kind: item.kind,
        position: item.position,
        debtors: debtors.map((d) => ({ person_id: d.person_id, amount_owed: d.amount_owed })),
      });
    }
    return result;
  }, [expenseId]);

  if (!group || !expense || !groupId || !expenseId) return <p className="text-slate-500">Loading...</p>;

  const handleSubmit = async (data: ExpenseInput & { items?: ExpenseItemInput[] }) => {
    const deviceId = await getDeviceId();
    await updateExpense({
      expenseId,
      currentVersion: expense.base_version,
      group,
      description: data.description,
      amount: data.amount,
      date: data.date,
      notes: data.notes,
      splitMode: data.split_mode,
      payers: data.payers.map((p) => ({ person_id: p.person_id, amount_paid: p.amount_paid })),
      debtors: data.debtors.map((d) => ({ person_id: d.person_id, amount_owed: d.amount_owed, source: d.source })),
      items: data.items,
      deviceId,
    });
    navigate(`/groups/${groupId}`);
  };

  const handleDelete = async () => {
    if (!groupId || !expenseId || !confirm("Delete this expense?")) return;
    const deviceId = await getDeviceId();
    await deleteExpense(expenseId, groupId, deviceId);
    navigate(`/groups/${groupId}`);
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <Link to={`/groups/${groupId}`} className="text-sm text-blue-600 hover:text-blue-800">Cancel</Link>
      </div>
      <ExpenseForm
        initialValues={{
          description: expense.description,
          amount: expense.amount,
          date: expense.date,
          notes: expense.notes,
          currency: group.default_currency,
          payers: currentPayers ?? [],
          debtors: currentDebtors ?? [],
          split_mode: expense.split_mode,
          items: currentItems ?? [],
        }}
        people={people}
        currency={group.default_currency}
        onSubmit={handleSubmit}
        submitLabel="Update Expense"
        onDelete={handleDelete}
      />
    </div>
  );
}
