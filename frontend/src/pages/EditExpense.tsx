import { useParams, useNavigate, Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../db/database";
import { updateExpense, deleteExpense, getDeviceId } from "../db/expense-crud";
import { PayerEditor } from "../components/PayerEditor";
import { DebtorEditor } from "../components/DebtorEditor";
import { validateExpense } from "../domain/validation";
import { useState, useEffect } from "react";
import type { ExpensePayer, ExpenseDebtor } from "../domain/types";

export default function EditExpense() {
  const { groupId, expenseId } = useParams<{ groupId: string; expenseId: string }>();
  const navigate = useNavigate();

  const group = useLiveQuery(() => db.groups.get(groupId ?? ""), [groupId]);
  const expense = useLiveQuery(() => db.expenses.get(expenseId ?? ""), [expenseId]);
  const people =
    useLiveQuery(
      () =>
        db.people
          .where({ group_id: groupId ?? "" })
          .filter((p) => !p.deleted_at)
          .toArray(),
      [groupId],
    ) ?? [];

  const currentPayers = useLiveQuery(() => db.expense_payers.where({ expense_id: expenseId ?? "" }).toArray(), [expenseId]);
  const currentDebtors = useLiveQuery(() => db.expense_debtors.where({ expense_id: expenseId ?? "" }).toArray(), [expenseId]);

  const [description, setDescription] = useState("");
  const [amountStr, setAmountStr] = useState("");
  const [date, setDate] = useState("");
  const [notes, setNotes] = useState("");
  const [payers, setPayers] = useState<ExpensePayer[]>([]);
  const [debtors, setDebtors] = useState<ExpenseDebtor[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (expense) { setDescription(expense.description); setAmountStr((expense.amount / 100).toFixed(2)); setDate(expense.date); setNotes(expense.notes ?? ""); } }, [expense]);
  useEffect(() => { if (currentPayers) setPayers(currentPayers); }, [currentPayers]);
  useEffect(() => { if (currentDebtors) setDebtors(currentDebtors); }, [currentDebtors]);

  const amountMinor = Math.round((Number(amountStr) || 0) * 100);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!group || !groupId || !expense || !expenseId) return;
    const validation = validateExpense({ amount: amountMinor }, payers, debtors);
    if (!validation.valid) { setError(validation.errors.join("\n")); return; }
    if (!description.trim()) { setError("Description is required"); return; }
    setSaving(true);
    try {
      const deviceId = await getDeviceId();
      await updateExpense({
        expenseId, currentVersion: expense.base_version, group,
        description: description.trim(), amount: amountMinor, date,
        notes: notes.trim() || undefined,
        payers: payers.map((p) => ({ person_id: p.person_id, amount_paid: p.amount_paid })),
        debtors: debtors.map((d) => ({ person_id: d.person_id, amount_owed: d.amount_owed })),
        deviceId,
      });
      navigate(`/groups/${groupId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update expense");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!groupId || !expenseId || !confirm("Delete this expense?")) return;
    const deviceId = await getDeviceId();
    await deleteExpense(expenseId, groupId, deviceId);
    navigate(`/groups/${groupId}`);
  };

  if (!group || !expense || !groupId || !expenseId) return <p className="text-slate-500">Loading...</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">Edit Expense</h1>
        <div className="flex gap-3">
          <button onClick={handleDelete} className="text-sm text-red-600 hover:text-red-800 transition">Delete</button>
          <Link to={`/groups/${groupId}`} className="text-sm text-blue-600 hover:text-blue-800">Cancel</Link>
        </div>
      </div>
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && <pre className="text-red-600 text-sm bg-red-50 p-3 rounded-md whitespace-pre-wrap">{error}</pre>}
        <div>
          <label className="block text-sm font-medium text-slate-600 mb-1">Description</label>
          <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent" required />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">Amount ({group.default_currency})</label>
            <input type="number" inputMode="decimal" step="0.01" min="0.01" value={amountStr} onChange={(e) => setAmountStr(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent" required />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">Date</label>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent" required />
          </div>
        </div>
        <PayerEditor groupId={groupId} payers={payers} people={people} expenseAmount={amountMinor} onChange={setPayers} />
        <DebtorEditor groupId={groupId} debtors={debtors} expenseAmount={amountMinor} people={people} onChange={setDebtors} />
        <div>
          <label className="block text-sm font-medium text-slate-600 mb-1">Notes (optional)</label>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent" />
        </div>
        <button type="submit" disabled={saving || amountMinor <= 0} className="w-full py-3 px-4 bg-blue-800 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 transition">
          {saving ? "Saving..." : "Update Expense"}
        </button>
      </form>
    </div>
  );
}
