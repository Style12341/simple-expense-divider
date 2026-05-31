import { PersonSelect } from "./PersonSelect";
import type { ExpensePayer, Person } from "../domain/types";
import { useMemo, useState, useRef, useEffect } from "react";
import { Input } from "./ui/input";

interface PayerEditorProps {
  payers: ExpensePayer[];
  people: Person[];
  expenseAmount: number;
  onChange: (payers: ExpensePayer[]) => void;
}

export function PayerEditor({
  payers,
  expenseAmount,
  people,
  onChange,
}: PayerEditorProps) {
  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);
  const selectedIds = new Set(payers.map((p) => p.person_id));
  const [rawAmounts, setRawAmounts] = useState<Record<string, string>>({});
  // Track whether the user has manually edited the sole payer's amount
  const manuallyEdited = useRef(false);

  const isSolePayer = payers.length === 1;
  const solePayerId = isSolePayer ? payers[0]!.person_id : null;

  // Auto-link single payer to expense amount when not manually edited
  useEffect(() => {
    if (isSolePayer && solePayerId && !manuallyEdited.current) {
      const payer = payers[0];
      if (payer && payer.amount_paid !== expenseAmount) {
        onChange([{ expense_id: payer.expense_id, person_id: payer.person_id, amount_paid: expenseAmount }]);
      }
    }
  }, [expenseAmount, isSolePayer, solePayerId]);

  const handleToggle = (ids: Set<string>) => {
    manuallyEdited.current = false;
    const next: ExpensePayer[] = [];
    for (const id of ids) {
      const existing = payers.find((p) => p.person_id === id);
      next.push(existing ?? { expense_id: "", person_id: id, amount_paid: 0 });
    }
    if (next.length === 1 && next[0]!.amount_paid === 0) {
      next[0]!.amount_paid = expenseAmount;
    }
    onChange(next);
  };

  const handleAmount = (personId: string, raw: string) => {
    manuallyEdited.current = true;
    setRawAmounts((prev) => ({ ...prev, [personId]: raw }));
    const val = raw === "" ? 0 : Math.round(Number(raw) * 100);
    const next = payers.map((p) =>
      p.person_id === personId ? { ...p, amount_paid: val } : p,
    );
    onChange(next);
  };

  const displayValue = (payer: ExpensePayer): string => {
    if (rawAmounts[payer.person_id] !== undefined) {
      return rawAmounts[payer.person_id]!;
    }
    return payer.amount_paid > 0 ? String(payer.amount_paid / 100) : "";
  };

  const payerTotal = payers.reduce((s, p) => s + p.amount_paid, 0);

  return (
    <div className="space-y-3">
      <PersonSelect
        people={people}
        selectedIds={selectedIds}
        onChange={handleToggle}
        label="Who paid?"
      />
      {payers.map((payer) => (
        <div key={payer.person_id} className="flex items-center gap-3">
          <label className="w-24 text-sm text-slate-700 truncate">
            {peopleById[payer.person_id]?.name ?? payer.person_id.slice(0, 8)}
          </label>
          <Input
            type="text"
            inputMode="decimal"
            value={displayValue(payer)}
            onChange={(e) => handleAmount(payer.person_id, e.target.value)}
            onBlur={() => {
              setRawAmounts((prev) => {
                const next = { ...prev };
                delete next[payer.person_id];
                return next;
              });
            }}
            placeholder="0.00"
            className="w-28 text-right"
          />
        </div>
      ))}
      <div className={`text-sm ${payerTotal === expenseAmount ? "text-green-600" : "text-red-600"}`}>
        Running total: {(payerTotal / 100).toFixed(2)} / {(expenseAmount / 100).toFixed(2)}
        {payerTotal !== expenseAmount && ` (${expenseAmount > payerTotal ? "missing" : "excess"} ${Math.abs(expenseAmount - payerTotal) / 100})`}
      </div>
    </div>
  );
}
