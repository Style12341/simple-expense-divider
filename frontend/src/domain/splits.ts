import type { SplitAllocation } from "./types";

export function equalSplit(amount: number, debtorIds: string[]): SplitAllocation {
  if (debtorIds.length === 0) throw new Error("Must have at least one debtor");
  if (amount <= 0) throw new Error("Amount must be positive");

  const sorted = [...debtorIds].sort();
  const base = Math.floor(amount / sorted.length);
  const remainder = amount - base * sorted.length;

  const result: SplitAllocation = {};
  for (let i = 0; i < sorted.length; i++) {
    const id = sorted[i] as string;
    result[id] = i < remainder ? base + 1 : base;
  }

  const total = Object.values(result).reduce((s, v) => s + v, 0);
  if (total !== amount) throw new Error(`Split invariant broken: total ${total} !== amount ${amount}`);
  return result;
}

export function manualSplit(amount: number, allocations: SplitAllocation): SplitAllocation {
  const total = Object.values(allocations).reduce((s, v) => s + v, 0);
  if (total !== amount) throw new Error(`Manual split total ${total} does not match expense amount ${amount}`);
  for (const [, val] of Object.entries(allocations)) {
    if (!Number.isInteger(val) || val < 0) throw new Error(`Invalid allocation: ${val}`);
  }
  return { ...allocations };
}

export function percentageSplit(amount: number, percentages: SplitAllocation): SplitAllocation {
  const totalPct = Object.values(percentages).reduce((s, v) => s + v, 0);
  if (totalPct !== 100 && Math.abs(totalPct - 100) > 0.01) {
    throw new Error(`Percentages sum to ${totalPct}, must be 100`);
  }
  const entries = Object.entries(percentages).sort(([a], [b]) => a.localeCompare(b));
  let allocated = 0;
  const result: SplitAllocation = {};
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) continue;
    const [personId, pct] = entry;
    const floored = Math.floor((amount * pct) / 100);
    result[personId] = floored;
    allocated += floored;
  }
  const remainder = amount - allocated;
  for (let i = 0; i < remainder; i++) {
    const personId = entries[i % entries.length]?.[0];
    if (personId) result[personId] = (result[personId] ?? 0) + 1;
  }
  return result;
}

export function weightSplit(amount: number, weights: SplitAllocation): SplitAllocation {
  for (const [, w] of Object.entries(weights)) {
    if (w <= 0) throw new Error("Weights must be positive");
  }
  const totalWeight = Object.values(weights).reduce((s, w) => s + w, 0);
  const entries = Object.entries(weights).sort(([a], [b]) => a.localeCompare(b));
  let allocated = 0;
  const result: SplitAllocation = {};
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (!entry) continue;
    const [personId, w] = entry;
    const floored = Math.floor((amount * w) / totalWeight);
    result[personId] = floored;
    allocated += floored;
  }
  const remainder = amount - allocated;
  for (let i = 0; i < remainder; i++) {
    const personId = entries[i % entries.length]?.[0];
    if (personId) result[personId] = (result[personId] ?? 0) + 1;
  }
  const total = Object.values(result).reduce((s, v) => s + v, 0);
  if (total !== amount) throw new Error(`Weight split total ${total} !== ${amount}`);
  return result;
}

export type SplitMode = "equal" | "manual" | "percentage" | "weight";
