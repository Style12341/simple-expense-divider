import { useForm } from "@tanstack/react-form";
import { PayerEditor } from "./PayerEditor";
import { DebtorEditor } from "./DebtorEditor";
import { expenseSchema } from "../domain/schemas";
import type { ExpenseInput } from "../domain/schemas";
import { useState } from "react";
import type { ExpensePayer, ExpenseDebtor, Person } from "../domain/types";
import { toMinorUnits } from "../lib/money";

interface ExpenseFormProps {
  initialValues?: {
    description: string;
    amount: number;
    date: string;
    notes?: string;
    currency: string;
    payers: ExpensePayer[];
    debtors: ExpenseDebtor[];
  };
  currency: string;
  people: Person[];
  onSubmit: (data: ExpenseInput) => Promise<void>;
  submitLabel: string;
  onDelete?: () => void;
}

export function ExpenseForm({
  initialValues,
  currency,
  people,
  onSubmit,
  submitLabel,
  onDelete,
}: ExpenseFormProps) {
  const [payers, setPayers] = useState<ExpensePayer[]>(
    initialValues?.payers ?? [],
  );
  const [debtors, setDebtors] = useState<ExpenseDebtor[]>(
    initialValues?.debtors ?? [],
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const form = useForm({
    defaultValues: {
      description: initialValues?.description ?? "",
      amountStr: initialValues?.amount
        ? (initialValues.amount / 100).toFixed(2)
        : "",
      date: initialValues?.date ?? new Date().toISOString().slice(0, 10),
      notes: initialValues?.notes ?? "",
    },
    onSubmit: async ({ value }) => {
      setError(null);

      if (!value.description.trim()) {
        setError("Description is required");
        return;
      }

      const amount = toMinorUnits(value.amountStr || "0");
      if (amount <= 0) {
        setError("Amount must be positive");
        return;
      }

      const data = {
        description: value.description.trim(),
        amount,
        currency,
        date: value.date,
        split_mode: "expense_level" as const,
        notes: value.notes?.trim() || undefined,
        payers: payers.map((p) => ({
          expense_id: "",
          person_id: p.person_id,
          amount_paid: p.amount_paid,
        })),
        debtors: debtors.map((d) => ({
          expense_id: "",
          person_id: d.person_id,
          amount_owed: d.amount_owed,
          source: "direct" as const,
        })),
      };

      const result = expenseSchema.safeParse(data);
      if (!result.success) {
        setError(
          result.error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("\n"),
        );
        return;
      }

      setSaving(true);
      try {
        await onSubmit(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save");
      } finally {
        setSaving(false);
      }
    },
  });

  const amountMinor = payers.reduce((s, p) => s + p.amount_paid, 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">{submitLabel}</h1>
        <div className="flex gap-3">
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="text-sm text-red-600 hover:text-red-800 transition"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void form.handleSubmit();
        }}
        className="space-y-5"
      >
        {error && (
          <pre className="text-red-600 text-sm bg-red-50 p-3 rounded-md whitespace-pre-wrap">
            {error}
          </pre>
        )}

        <form.Field name="description">
          {(field) => (
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1">
                Description
              </label>
              <input
                type="text"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                placeholder="Dinner at Luigi's"
                className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                required
              />
            </div>
          )}
        </form.Field>

        <div className="grid grid-cols-2 gap-4">
          <form.Field name="amountStr">
            {(field) => (
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-1">
                  Amount ({currency})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  required
                />
              </div>
            )}
          </form.Field>

          <form.Field name="date">
            {(field) => (
              <div>
                <label className="block text-sm font-medium text-slate-600 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                  required
                />
              </div>
            )}
          </form.Field>
        </div>

        <PayerEditor
          payers={payers}
          people={people}
          expenseAmount={amountMinor}
          onChange={setPayers}
        />

        <DebtorEditor
          debtors={debtors}
          expenseAmount={amountMinor}
          people={people}
          onChange={setDebtors}
        />

        <form.Field name="notes">
          {(field) => (
            <div>
              <label className="block text-sm font-medium text-slate-600 mb-1">
                Notes (optional)
              </label>
              <textarea
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>
          )}
        </form.Field>

        <button
          type="submit"
          disabled={saving}
          className="w-full py-3 px-4 bg-blue-800 text-white font-semibold rounded-lg hover:bg-blue-700 disabled:opacity-50 transition"
        >
          {saving ? "Saving..." : submitLabel}
        </button>
      </form>
    </div>
  );
}
