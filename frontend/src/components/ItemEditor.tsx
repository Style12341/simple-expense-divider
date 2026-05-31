import { useState, useMemo, useEffect, useRef } from "react";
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
  expenseAmount: number;
  onChange: (items: ExpenseItemInput[]) => void;
}

const SPLIT_MODES: SplitMode[] = ["equal", "manual", "percentage", "weight"];

let itemIdCounter = 0;
function nextItemId(): string {
  return `item_${++itemIdCounter}_${Date.now()}`;
}

export function ItemEditor({ items, people, expenseAmount, onChange }: ItemEditorProps) {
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

  // Pure function: compute debtor amounts for a given amount and split mode
  const computeSplit = (
    amount: number,
    ids: string[],
    mode: SplitMode,
    itemId: string,
  ): Record<string, number> | null => {
    if (ids.length === 0 || amount <= 0) return null;
    try {
      switch (mode) {
        case "equal": {
          const result = equalSplit(amount, ids);
          // equalSplit already guarantees deterministic total via remainder distribution
          return result;
        }
        case "manual": {
          const allocs = rawAllocs[itemId] ?? {};
          const manual: Record<string, number> = {};
          for (const id of ids) {
            manual[id] = Math.round((Number(allocs[id]) || 0) * 100);
          }
          const total = Object.values(manual).reduce((s, v) => s + v, 0);
          if (total !== amount) return null;
          return manual;
        }
        case "percentage": {
          const allocs = rawAllocs[itemId] ?? {};
          let totalPct = 0;
          const pcts: { id: string; pct: number }[] = [];
          for (const id of ids) {
            const pct = Number(allocs[id]) || 0;
            pcts.push({ id, pct });
            totalPct += pct;
          }
          if (Math.abs(totalPct - 100) > 0.01) return null;
          // Compute integer shares with remainder distribution
          let remaining = amount;
          const result: Record<string, number> = {};
          const shares = pcts.map(({ id, pct }) => ({
            id,
            share: Math.floor(amount * pct / 100),
          }));
          for (const { id, share } of shares) {
            result[id] = share;
            remaining -= share;
          }
          // Distribute remaining cents to largest-share debtors
          const sorted = [...shares].sort((a, b) => b.share - a.share);
          for (let r = 0; r < remaining && r < sorted.length; r++) {
            result[sorted[r]!.id]! += 1;
          }
          return result;
        }
        case "weight": {
          const allocs = rawAllocs[itemId] ?? {};
          const weights: { id: string; w: number }[] = [];
          let totalWeight = 0;
          for (const id of ids) {
            const w = Number(allocs[id]) || 1;
            weights.push({ id, w });
            totalWeight += w;
          }
          // Compute integer shares with remainder distribution
          let remaining = amount;
          const result: Record<string, number> = {};
          const shares = weights.map(({ id, w }) => ({
            id,
            share: Math.floor(amount * w / totalWeight),
          }));
          for (const { id, share } of shares) {
            result[id] = share;
            remaining -= share;
          }
          const sorted = [...shares].sort((a, b) => b.share - a.share);
          for (let r = 0; r < remaining && r < sorted.length; r++) {
            result[sorted[r]!.id]! += 1;
          }
          return result;
        }
      }
    } catch {
      return null;
    }
  };

  // Recompute debtors on mode/people change and update state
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

    const result = computeSplit(item.amount, ids, mode, itemId);
    if (!result) return;

    const debtors: ExpenseItemDebtorInput[] = Object.entries(result).map(
      ([person_id, amount_owed]) => ({ person_id, amount_owed }),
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
  const regularItems = items.filter((item) => item.kind === "regular");
  const regularTotal = regularItems.reduce((sum, item) => sum + item.amount, 0);
  const restoAmount = Math.max(0, expenseAmount - regularTotal);
  const restoItem = items.find((item) => item.kind === "rest");

  // Unified Resto sync: keep exactly one Resto item matching the remainder
  const skipSync = useRef(false);
  useEffect(() => {
    // Guard: skip if change was triggered by distribute (which removes resto)
    if (skipSync.current) {
      skipSync.current = false;
      return;
    }

    if (restoAmount > 0) {
      if (restoItem) {
        // Update existing Resto amount if it changed
        if (restoItem.amount !== restoAmount) {
          const next = items.map((i) =>
            i.id === restoItem.id ? { ...i, amount: restoAmount } : i,
          );
          onChange(next);
        }
      } else {
        // Create Resto item
        const newResto: ExpenseItemInput = {
          id: nextItemId(),
          description: "Resto",
          amount: restoAmount,
          kind: "rest",
          position: items.length,
          debtors: [],
        };
        onChange([...items, newResto]);
      }
    } else if (restoAmount === 0 && restoItem) {
      // Remove Resto when regular items cover full amount
      onChange(regularItems);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, expenseAmount]);

  const handleDistributeResto = () => {
    if (restoAmount <= 0 || regularItems.length === 0) return;
    let remaining = restoAmount;
    const dist: ExpenseItemInput[] = [];

    // Distribute proportionally
    for (const item of regularItems) {
      const share = Math.floor(restoAmount * item.amount / regularTotal);
      dist.push({ ...item, amount: item.amount + share });
      remaining -= share;
    }

    // Distribute remainder (1 cent each) to largest items
    const byAmount = [...dist].map((item, i) => ({ i, amount: item.amount })).sort((a, b) => b.amount - a.amount);
    for (let r = 0; r < remaining && r < byAmount.length; r++) {
      const idx = byAmount[r]!.i;
      dist[idx] = { ...dist[idx]!, amount: dist[idx]!.amount + 1 };
    }

    // Recalculate debtors for each item with new amounts
    const recalculated = dist.map((item, i) => {
      const original = regularItems[i];
      if (!original || original.debtors.length === 0) return item;
      const ids = new Set(original.debtors.map((d) => d.person_id));
      const itemId = item.id ?? String(i);
      const mode = itemModes[itemId] ?? "equal";
      const result = computeSplit(item.amount, Array.from(ids), mode, itemId);
      if (!result) return item;
      const debtors: ExpenseItemDebtorInput[] = Object.entries(result).map(
        ([person_id, amount_owed]) => ({ person_id, amount_owed }),
      );
      return { ...item, debtors };
    });

    // Replace items: regular items with distributed amounts and recalculated debtors, no resto
    const nonRegular = items.filter((i) => i.kind !== "rest" && i.kind !== "regular");
    skipSync.current = true;
    onChange([...recalculated, ...nonRegular]);
  };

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
          const isResto = item.kind === "rest";

          return (
            <div
              key={itemId}
              className={`border rounded-lg p-3 space-y-3 ${isResto ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}
            >
              <div className="flex items-center gap-2">
                <span className={`text-xs font-semibold ${isResto ? "text-amber-700" : "text-slate-500"}`}>
                  {isResto ? "Resto" : `#${index + 1}`}
                </span>
                {isResto ? (
                  <span className="flex-1 text-sm text-amber-700">Unmatched remainder — assign debtors below</span>
                ) : (
                  <>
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
                      onBlur={() => {
                        // Recalculate debtors when amount changes and debtors exist
                        if (item.debtors.length > 0) {
                          const ids = new Set(item.debtors.map((d) => d.person_id));
                          recomputeDebtors(index, ids, itemModes[itemId] ?? "equal");
                        }
                      }}
                      placeholder="0.00"
                      className="w-24 text-right"
                    />
                  </>
                )}
                {isResto ? (
                  <span className="w-24 text-right text-sm font-medium text-amber-700">
                    {(item.amount / 100).toFixed(2)}
                  </span>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => handleRemoveItem(index)}
                    className="text-red-500"
                  >
                    ×
                  </Button>
                )}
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
        <div className="text-sm text-slate-500 bg-slate-50 p-2 rounded space-y-1">
          <div>Regular items total: {(regularTotal / 100).toFixed(2)} / {(expenseAmount / 100).toFixed(2)}</div>
          {restoAmount > 0 && (
            <div className="text-amber-600">
              Remaining: {(restoAmount / 100).toFixed(2)} (assigned to Resto)
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={handleDistributeResto}
                className="ml-2"
              >
                Distribute to items
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
