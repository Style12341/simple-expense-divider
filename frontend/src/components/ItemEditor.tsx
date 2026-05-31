import { useState, useMemo } from "react";
import { PersonSelect } from "./PersonSelect";
import type { Person } from "../domain/types";
import type { ExpenseItemInput, ExpenseItemDebtorInput } from "../domain/schemas";
import { equalSplit } from "../domain/splits";
import type { SplitMode } from "../domain/splits";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

interface ItemEditorProps {
  items: ExpenseItemInput[];
  people: Person[];
  onChange: (items: ExpenseItemInput[]) => void;
}

const SPLIT_MODES: SplitMode[] = ["equal", "manual", "percentage", "weight"];

let itemIdCounter = 0;
function nextItemId(): string {
  return `item_${++itemIdCounter}_${Date.now()}`;
}

export function ItemEditor({ items, people, onChange }: ItemEditorProps) {
  const peopleById = useMemo(
    () => Object.fromEntries(people.map((p) => [p.id, p])),
    [people],
  );

  // Track which debtor mode each item uses + raw allocations
  const [itemModes, setItemModes] = useState<Record<string, SplitMode>>({});
  const [rawAllocs, setRawAllocs] = useState<Record<string, Record<string, string>>>({});

  const handleAddItem = () => {
    const newItem: ExpenseItemInput = {
      id: nextItemId(),
      description: "",
      amount: 0,
      kind: "regular",
      position: items.length,
      debtors: [],
    };
    onChange([...items, newItem]);
  };

  const handleRemoveItem = (index: number) => {
    const next = items.filter((_, i) => i !== index);
    // Re-index positions
    onChange(next.map((item, i) => ({ ...item, position: i })));
  };

  const handleUpdateItem = (index: number, updates: Partial<ExpenseItemInput>) => {
    const next = [...items];
    next[index] = { ...next[index]!, ...updates };
    onChange(next);
  };

  const handleToggleDebtors = (itemIndex: number, ids: Set<string>) => {
    const item = items[itemIndex]!;
    const mode = itemModes[item.id ?? String(itemIndex)] ?? "equal";
    recomputeDebtors(itemIndex, ids, mode);
  };

  const recomputeDebtors = (
    itemIndex: number,
    debtorIds: Set<string>,
    mode: SplitMode,
  ) => {
    const item = items[itemIndex]!;
    const ids = Array.from(debtorIds);
    if (ids.length === 0 || item.amount <= 0) {
      handleUpdateItem(itemIndex, { debtors: [] });
      return;
    }

    const itemId = item.id ?? String(itemIndex);
    setItemModes((prev) => ({ ...prev, [itemId]: mode }));

    let result: Record<string, number> = {};
    try {
      switch (mode) {
        case "equal":
          result = equalSplit(item.amount, ids);
          break;
        case "manual": {
          const allocs = rawAllocs[itemId] ?? {};
          const manual: Record<string, number> = {};
          for (const id of ids) {
            manual[id] = Math.round((Number(allocs[id]) || 0) * 100);
          }
          const total = Object.values(manual).reduce((s, v) => s + v, 0);
          if (total !== item.amount) {
            // Don't update debtors if manual doesn't match
            return;
          }
          result = manual;
          break;
        }
        case "percentage": {
          const allocs = rawAllocs[itemId] ?? {};
          let totalPct = 0;
          const percentages: Record<string, number> = {};
          for (const id of ids) {
            const pct = Number(allocs[id]) || 0;
            percentages[id] = pct;
            totalPct += pct;
          }
          if (Math.abs(totalPct - 100) > 0.01) return;
          // Simple percentage computation
          for (const id of ids) {
            result[id] = Math.round((item.amount * (percentages[id] ?? 0)) / 100);
          }
          break;
        }
        case "weight": {
          const allocs = rawAllocs[itemId] ?? {};
          const weights: Record<string, number> = {};
          let totalWeight = 0;
          for (const id of ids) {
            weights[id] = Number(allocs[id]) || 1;
            totalWeight += weights[id] ?? 0;
          }
          for (const id of ids) {
            result[id] = Math.round((item.amount * (weights[id] ?? 1)) / totalWeight);
          }
          break;
        }
      }
    } catch {
      return;
    }

    const debtors: ExpenseItemDebtorInput[] = Object.entries(result).map(
      ([person_id, amount_owed]) => ({
        person_id,
        amount_owed,
      }),
    );
    handleUpdateItem(itemIndex, { debtors });
  };

  const handleAllocChange = (itemId: string, personId: string, value: string) => {
    setRawAllocs((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? {}), [personId]: value },
    }));
  };

  const handleModeChange = (itemIndex: number, mode: SplitMode) => {
    const item = items[itemIndex]!;
    const itemId = item.id ?? String(itemIndex);
    setItemModes((prev) => ({ ...prev, [itemId]: mode }));
    const ids = new Set(item.debtors.map((d) => d.person_id));
    recomputeDebtors(itemIndex, ids, mode);
  };

  const handleAddAllPeople = (itemIndex: number) => {
    const allIds = new Set(people.map((p) => p.id));
    handleToggleDebtors(itemIndex, allIds);
  };

  const handleCopyFromPrevious = (itemIndex: number) => {
    if (itemIndex <= 0) return;
    const prev = items[itemIndex - 1]!;
    const current = items[itemIndex]!;
    // Copy debtor assignments from previous item
    handleUpdateItem(itemIndex, {
      debtors: prev.debtors.map((d) => ({ ...d, amount_owed: 0 })),
    });
    // Trigger recompute with current mode
    const mode = itemModes[current.id ?? String(itemIndex)] ?? "equal";
    recomputeDebtors(itemIndex, new Set(prev.debtors.map((d) => d.person_id)), mode);
  };

  // Compute Resto
  const regularTotal = items
    .filter((item) => item.kind === "regular")
    .reduce((sum, item) => sum + item.amount, 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-600">Items</h3>
        <Button type="button" variant="secondary" size="xs" onClick={handleAddItem}>
          + Add Item
        </Button>
      </div>

      {items.map((item, index) => {
        const itemId = item.id ?? String(index);
        const mode = itemModes[itemId] ?? "equal";
        const selectedIds = new Set(item.debtors.map((d) => d.person_id));
        const debtorTotal = item.debtors.reduce((s, d) => s + d.amount_owed, 0);

        return (
          <div
            key={itemId}
            className="border border-slate-200 rounded-lg p-3 space-y-3"
          >
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">
                #{index + 1}
              </span>
              <Input
                type="text"
                value={item.description}
                onChange={(e) =>
                  handleUpdateItem(index, { description: e.target.value })
                }
                placeholder="Item description"
                className="flex-1"
              />
              <Input
                type="text"
                inputMode="decimal"
                value={item.amount > 0 ? String(item.amount / 100) : ""}
                onChange={(e) => {
                  const val = Math.round((Number(e.target.value) || 0) * 100);
                  handleUpdateItem(index, { amount: val });
                }}
                placeholder="0.00"
                className="w-24 text-right"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => handleRemoveItem(index)}
                className="text-red-500"
              >
                ×
              </Button>
            </div>

            {/* Item debtor selection */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <PersonSelect
                  people={people}
                  selectedIds={selectedIds}
                  onChange={(ids) => handleToggleDebtors(index, ids)}
                  label="Debtors"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => handleAddAllPeople(index)}
                >
                  All
                </Button>
                {index > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => handleCopyFromPrevious(index)}
                  >
                    Copy
                  </Button>
                )}
              </div>

              {/* Split mode for this item */}
              {selectedIds.size > 0 && (
                <>
                  <div className="flex gap-1 flex-wrap">
                    {SPLIT_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleModeChange(index, m)}
                        className={`px-2 py-0.5 rounded text-xs font-medium border ${
                          mode === m
                            ? "bg-blue-100 border-blue-400 text-blue-800"
                            : "bg-white border-slate-300 text-slate-600"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>

                  {/* Debtor amounts */}
                  <ul className="space-y-1 text-xs">
                    {item.debtors.map((d) => (
                      <li
                        key={d.person_id}
                        className="flex items-center justify-between"
                      >
                        <span className="text-slate-600">
                          {peopleById[d.person_id]?.name ?? d.person_id.slice(0, 8)}
                        </span>
                        <span className="font-medium">
                          {(d.amount_owed / 100).toFixed(2)}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {/* Manual/percentage/weight inputs */}
                  {(mode === "manual" || mode === "percentage" || mode === "weight") && (
                    <div className="space-y-1 pl-2 border-l-2 border-slate-200">
                      {item.debtors.map((d) => (
                        <div key={d.person_id} className="flex items-center gap-2">
                          <span className="text-xs text-slate-500 w-20 truncate">
                            {peopleById[d.person_id]?.name ?? d.person_id.slice(0, 8)}
                          </span>
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={rawAllocs[itemId]?.[d.person_id] ?? ""}
                            onChange={(e) => {
                              handleAllocChange(itemId, d.person_id, e.target.value);
                            }}
                            onBlur={() => {
                              recomputeDebtors(
                                index,
                                selectedIds,
                                mode,
                              );
                            }}
                            placeholder={
                              mode === "percentage" ? "0" : mode === "weight" ? "1" : "0.00"
                            }
                            className="w-20 text-right text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div
                    className={`text-xs ${debtorTotal === item.amount ? "text-green-600" : "text-red-600"}`}
                  >
                    Debtor total: {(debtorTotal / 100).toFixed(2)} /{" "}
                    {(item.amount / 100).toFixed(2)}
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })}

      {items.length > 0 && (
        <div className="text-sm text-slate-500 bg-slate-50 p-2 rounded">
          Regular items total: {(regularTotal / 100).toFixed(2)}
          {items.some((i) => i.kind === "rest") && (
            <> (Resto item is separate)</>
          )}
        </div>
      )}
    </div>
  );
}
