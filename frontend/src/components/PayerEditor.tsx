import { PersonSelect } from "./PersonSelect";
import type { ExpensePayer, Person } from "../domain/types";
import { useMemo, useState } from "react";

interface PayerEditorProps {
  groupId: string;
  payers: ExpensePayer[];
  people: Person[];
  expenseAmount: number;
  onChange: (payers: ExpensePayer[]) => void;
}

export function PayerEditor({
  groupId,
  payers,
  expenseAmount,
  people,
  onChange,
}: PayerEditorProps) {
  const peopleById = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people]);
  const selectedIds = new Set(payers.map((p) => p.person_id));
  // Track raw input strings so typing isn't interrupted by formatting
  const [rawAmounts, setRawAmounts] = useState<Record<string, string>>({});

  const handleToggle = (ids: Set<string>) => {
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
    // Keep raw string so cursor and typing work naturally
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
        groupId={groupId}
        selectedIds={selectedIds}
        onChange={handleToggle}
        label="Who paid?"
      />
      {payers.map((payer) => (
        <div key={payer.person_id} className="flex items-center gap-3">
          <label className="w-24 text-sm text-slate-700 truncate">
            {peopleById[payer.person_id]?.name ?? payer.person_id.slice(0, 8)}
          </label>
          <input
            type="text"
            inputMode="decimal"
            value={displayValue(payer)}
            onChange={(e) => handleAmount(payer.person_id, e.target.value)}
            onBlur={() => {
              // Clear raw string on blur so display reflects committed value
              setRawAmounts((prev) => {
                const next = { ...prev };
                delete next[payer.person_id];
                return next;
              });
            }}
            placeholder="0.00"
            className="w-28 px-3 py-1.5 border border-slate-300 rounded-md text-right focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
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
