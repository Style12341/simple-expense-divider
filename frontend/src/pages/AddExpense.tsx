import { useParams, useNavigate, Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { createExpense, getDeviceId } from "../db/expense-crud";
import { ExpenseForm } from "../components/ExpenseForm";
import { usePeople } from "../hooks/usePeople";
import type { ExpenseInput, ExpenseItemInput } from "../domain/schemas";

export default function AddExpense() {
  const { groupId } = useParams<{ groupId: string }>();
  const navigate = useNavigate();

  const group = useLiveQuery(() => db.groups.get(groupId ?? ""), [groupId]);
  const people = usePeople(groupId ?? "");

  if (!group || !groupId) return <p className="text-slate-500">Loading...</p>;

  if (people.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-800">Add Expense</h1>
        <p className="text-slate-500">You need to add people to this group before creating expenses.</p>
        <Link to={`/groups/${groupId}/people`} className="text-blue-600 hover:text-blue-800 underline">Go to People</Link>
      </div>
    );
  }

  const handleSubmit = async (data: ExpenseInput & { items?: ExpenseItemInput[] }) => {
    const deviceId = await getDeviceId();
    await createExpense({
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

  return (
    <ExpenseForm
      people={people}
      currency={group.default_currency}
      onSubmit={handleSubmit}
      submitLabel="Save Expense"
    />
  );
}
