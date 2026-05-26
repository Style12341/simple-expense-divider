import { PersonSelect } from "./PersonSelect";
import type { ExpenseDebtor, Person } from "../domain/types";
import type { SplitMode } from "../domain/splits";
import { useState, useMemo } from "react";
import {
  equalSplit,
  manualSplit,
  percentageSplit,
  weightSplit,
} from "../domain/splits";

interface DebtorEditorProps {
  groupId: string;
  debtors: ExpenseDebtor[];
  expenseAmount: number;
  people: Person[];
  onChange: (debtors: ExpenseDebtor[]) => void;
}

const SPLIT_MODES: SplitMode[] = ["equal", "manual", "percentage", "weight"];

export function DebtorEditor({
  groupId,
  debtors,
  expenseAmount,
  people,
  onChange,
}: DebtorEditorProps) {
  const [mode, setMode] = useState<SplitMode>("equal");
  // For manual/percentage/weight modes
  const [allocations, setAllocations] = useState<Record<string, string>>({});

  const peopleById = useMemo(
    () => Object.fromEntries(people.map((p) => [p.id, p])),
    [people],
  );

  const selectedIds = new Set(debtors.map((d) => d.person_id));

  const handleToggle = (ids: Set<string>) => {
    recomputeWithDebtors(ids, mode);
  };

  const recomputeWithDebtors = (
    debtorIds: Set<string>,
    currentMode: SplitMode,
  ) => {
    const ids = Array.from(debtorIds);
    if (ids.length === 0) {
      onChange([]);
      return;
    }

    try {
      let result: Record<string, number> = {};
      switch (currentMode) {
        case "equal":
          result = equalSplit(expenseAmount, ids);
          break;
        case "manual": {
          const manual = Object.fromEntries(
            ids.map((id) => [id, Math.round((Number(allocations[id]) || 0) * 100)]),
          );
          result = manualSplit(expenseAmount, manual);
          break;
        }
        case "percentage": {
          const pcts = Object.fromEntries(
            ids.map((id) => [id, Number(allocations[id]) || 0]),
          );
          result = percentageSplit(expenseAmount, pcts);
          break;
        }
        case "weight": {
          const weights = Object.fromEntries(
            ids.map((id) => [id, Number(allocations[id]) || 1]),
          );
          result = weightSplit(expenseAmount, weights);
          break;
        }
      }

      const next: ExpenseDebtor[] = Object.entries(result).map(
        ([person_id, amount_owed]) => ({
          expense_id: "",
          person_id,
          amount_owed,
          source: "direct" as const,
        }),
      );
      onChange(next);
    } catch {
      // Validation will catch on save — keep current debtors
    }
  };

  const handleAllocChange = (personId: string, value: string) => {
    const next = { ...allocations, [personId]: value };
    setAllocations(next);
  };

  const debtorTotal = debtors.reduce((s, d) => s + d.amount_owed, 0);

  return (
    <div className="space-y-3">
      <PersonSelect
        groupId={groupId}
        selectedIds={selectedIds}
        onChange={handleToggle}
        label="Who owes?"
      />

      {/* Split mode selector */}
      <div>
        <label className="block text-sm font-medium text-slate-600 mb-1">
          Split mode
        </label>
        <div className="flex gap-2 flex-wrap">
          {SPLIT_MODES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                recomputeWithDebtors(selectedIds, m);
              }}
              className={`px-3 py-1 rounded-md text-sm font-medium transition border ${
                mode === m
                  ? "bg-blue-100 border-blue-400 text-blue-800"
                  : "bg-white border-slate-300 text-slate-600 hover:border-slate-400"
              }`}
            >
              {m === "equal"
                ? "Equal"
                : m === "manual"
                  ? "Manual"
                  : m === "percentage"
                    ? "%"
                    : "Weight"}
            </button>
          ))}
        </div>
      </div>

      {/* Debtor details */}
      {debtors.length > 0 && (
        <ul className="space-y-2">
          {debtors.map((d) => (
            <li
              key={d.person_id}
              className="flex items-center justify-between py-1"
            >
              <span className="text-sm text-slate-700">
                {peopleById[d.person_id]?.name ?? d.person_id.slice(0, 8)}
              </span>
              <span className="text-sm font-medium text-slate-800">
                {(d.amount_owed / 100).toFixed(2)}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className={`text-sm ${debtorTotal === expenseAmount ? "text-green-600" : "text-red-600"}`}>
        Debtor total: {(debtorTotal / 100).toFixed(2)} / {(expenseAmount / 100).toFixed(2)}
      </div>

      {/* Manual inputs (shown when manual/percentage/weight) */}
      {(mode === "manual" || mode === "percentage" || mode === "weight") &&
        debtors.length > 0 && (
          <div className="space-y-2 pl-4 border-l-2 border-slate-200">
            <p className="text-xs text-slate-500">
              {mode === "percentage"
                ? "Enter percentages (must sum to 100)"
                : mode === "weight"
                  ? "Enter weights (positive numbers)"
                  : "Enter amounts in display units (e.g., 10.50)"}
            </p>
            {debtors.map((d) => (
              <div
                key={d.person_id}
                className="flex items-center gap-2"
              >
                <span className="text-sm text-slate-700 w-24">
                  {peopleById[d.person_id]?.name ?? d.person_id.slice(0, 8)}
                </span>
                <input
                  type="text"
                  inputMode={mode === "percentage" ? "numeric" : "decimal"}
                  value={allocations[d.person_id] ?? ""}
                  onChange={(e) => {
                    handleAllocChange(d.person_id, e.target.value);
                  }}
                  onBlur={() => recomputeWithDebtors(selectedIds, mode)}
                  placeholder={
                    mode === "percentage"
                      ? "0"
                      : mode === "weight"
                        ? "1"
                        : "0.00"
                  }
                  className="w-24 px-2 py-1 border border-slate-300 rounded-md text-right focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                />
              </div>
            ))}
          </div>
        )}
    </div>
  );
}
