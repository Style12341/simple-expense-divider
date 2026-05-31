import { useForm } from "@tanstack/react-form";
import { PayerEditor } from "./PayerEditor";
import { DebtorEditor } from "./DebtorEditor";
import { ItemEditor } from "./ItemEditor";
import { expenseSchema } from "../domain/schemas";
import type { ExpenseInput } from "../domain/schemas";
import type { ExpenseItemInput } from "../domain/schemas";
import { useState, useMemo, useEffect, useRef } from "react";
import type { ExpensePayer, ExpenseDebtor, Person, SplitMode } from "../domain/types";
import { toMinorUnits } from "../lib/money";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface ExpenseFormProps {
  initialValues?: {
    description: string;
    amount: number;
    date: string;
    notes?: string;
    currency: string;
    payers: ExpensePayer[];
    debtors: ExpenseDebtor[];
    split_mode?: SplitMode;
    items?: ExpenseItemInput[];
  };
  currency: string;
  people: Person[];
  onSubmit: (data: ExpenseInput & { items?: ExpenseItemInput[] }) => Promise<void>;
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
  const [splitMode, setSplitMode] = useState<SplitMode>(
    initialValues?.split_mode ?? "expense_level",
  );
  const [items, setItems] = useState<ExpenseItemInput[]>(
    initialValues?.items ?? [],
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Sync state when initialValues resolves with real data (async edit mode)
  const syncedItems = useRef(false);
  const syncedPayers = useRef(false);
  useEffect(() => {
    if (!initialValues) return;

    // Sync payers/debtors/splitMode when they arrive
    if (!syncedPayers.current && initialValues.payers?.length) {
      syncedPayers.current = true;
      setPayers(initialValues.payers);
      setDebtors(initialValues.debtors ?? []);
      setSplitMode(initialValues.split_mode ?? "expense_level");
    }

    // Sync items separately — they may load after payers
    if (!syncedItems.current && initialValues.items && initialValues.items.length > 0) {
      syncedItems.current = true;
      setItems(initialValues.items);
      // Ensure splitMode reflects itemized expenses
      if (initialValues.split_mode === "itemized") {
        setSplitMode("itemized");
      }
    }
  }, [initialValues?.items, initialValues?.payers]);

  // Compute derived expense debtors from items when in itemized mode
  const derivedDebtors = useMemo(() => {
    if (splitMode !== "itemized") return null;
    const byPerson = new Map<string, number>();
    for (const item of items) {
      for (const d of item.debtors) {
        byPerson.set(d.person_id, (byPerson.get(d.person_id) ?? 0) + d.amount_owed);
      }
    }
    return Array.from(byPerson.entries()).map(([person_id, amount_owed]) => ({
      expense_id: "",
      person_id,
      amount_owed,
      source: "derived_from_items" as const,
    }));
  }, [splitMode, items]);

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

      // For itemized mode: validate items before submitting
      if (splitMode === "itemized") {
        // Validate each item has debtors
        for (let i = 0; i < items.length; i++) {
          const item = items[i]!;
          if (!item.description.trim()) {
            setError(`Item #${i + 1}: description is required`);
            return;
          }
          if (item.amount <= 0) {
            setError(`Item #${i + 1}: amount must be positive`);
            return;
          }
          const itemDebtorTotal = item.debtors.reduce((s, d) => s + d.amount_owed, 0);
          if (itemDebtorTotal !== item.amount) {
            setError(`Item #${i + 1}: debtor total (${(itemDebtorTotal / 100).toFixed(2)}) does not match item amount (${(item.amount / 100).toFixed(2)})`);
            return;
          }
        }
        // Validate Resto computation
        const regularTotal = items.filter(i => i.kind === "regular").reduce((s, i) => s + i.amount, 0);
        if (regularTotal > amount) {
          setError(`Regular item total (${(regularTotal / 100).toFixed(2)}) exceeds expense amount (${(amount / 100).toFixed(2)})`);
          return;
        }
        // Validate derived totals match expense amount
        const derivedTotal = (derivedDebtors ?? []).reduce((s, d) => s + d.amount_owed, 0);
        if (derivedTotal !== amount) {
          setError(`Derived debtor total (${(derivedTotal / 100).toFixed(2)}) does not match expense amount (${(amount / 100).toFixed(2)})`);
          return;
        }
      }

      const finalDebtors = splitMode === "itemized"
        ? (derivedDebtors ?? [])
        : debtors.map((d) => ({
            expense_id: "",
            person_id: d.person_id,
            amount_owed: d.amount_owed,
            source: "direct" as const,
          }));

      const data = {
        description: value.description.trim(),
        amount,
        currency,
        date: value.date,
        split_mode: splitMode,
        notes: value.notes?.trim() || undefined,
        payers: payers.map((p) => ({
          expense_id: "",
          person_id: p.person_id,
          amount_paid: p.amount_paid,
        })),
        debtors: finalDebtors,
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
        await onSubmit({ ...data, items: splitMode === "itemized" ? items : undefined });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to save");
      } finally {
        setSaving(false);
      }
    },
  });

  // Track expense amount reactively (separate state synced with form field)
  const [trackedAmountStr, setTrackedAmountStr] = useState(
    initialValues?.amount ? (initialValues.amount / 100).toFixed(2) : "",
  );
  const amountMinor = toMinorUnits(trackedAmountStr || "0");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-slate-800">{submitLabel}</h1>
        <div className="flex gap-3">
          {onDelete && (
            <Button type="button" variant="destructive" size="sm" onClick={onDelete}>
              Delete
            </Button>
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
              <Input
                type="text"
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
                placeholder="Dinner at Luigi's"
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
                <Input
                  type="text"
                  inputMode="decimal"
                  value={field.state.value}
                  onChange={(e) => {
                    setTrackedAmountStr(e.target.value);
                    field.handleChange(e.target.value);
                  }}
                  placeholder="0.00"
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
                <Input
                  type="date"
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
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

        {/* Split mode toggle */}
        <div>
          <label className="block text-sm font-medium text-slate-600 mb-1">
            Split mode
          </label>
          <div className="flex gap-2">
            {(["expense_level", "itemized"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setSplitMode(mode)}
                className={`px-3 py-1.5 rounded-md text-sm font-medium transition border ${
                  splitMode === mode
                    ? "bg-blue-100 border-blue-400 text-blue-800"
                    : "bg-white border-slate-300 text-slate-600 hover:border-slate-400"
                }`}
              >
                {mode === "expense_level" ? "Simple" : "Itemized"}
              </button>
            ))}
          </div>
        </div>

        {splitMode === "itemized" ? (
          <ItemEditor
            items={items}
            people={people}
            expenseAmount={amountMinor}
            onChange={setItems}
          />
        ) : (
          <DebtorEditor
            debtors={debtors}
            expenseAmount={amountMinor}
            people={people}
            onChange={setDebtors}
          />
        )}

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
                className="w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
              />
            </div>
          )}
        </form.Field>

        <Button
          type="submit"
          disabled={saving}
          className="w-full"
        >
          {saving ? "Saving..." : submitLabel}
        </Button>
      </form>
    </div>
  );
}
