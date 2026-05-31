import { describe, it, expect } from "vitest";
import { greedySettlement, exactDPSettlement } from "./settlement";

describe("greedySettlement", () => {
  it("settles one creditor and two debtors", () => {
    const balances = new Map([
      ["a", 6667],
      ["b", -3333],
      ["c", -3334],
    ]);

    const txs = greedySettlement(balances, "USD", "g1");

    expect(txs.length).toBeGreaterThan(0);
    // Each transaction: debtor pays creditor
    for (const tx of txs) {
      expect(tx.currency).toBe("USD");
      expect(tx.group_id).toBe("g1");
    }

    // Sum of all transactions should clear all balances
    const remaining = new Map(balances);
    for (const tx of txs) {
      remaining.set(tx.from_person_id, (remaining.get(tx.from_person_id) ?? 0) + tx.amount);
      remaining.set(tx.to_person_id, (remaining.get(tx.to_person_id) ?? 0) - tx.amount);
    }
    for (const [, bal] of remaining) {
      expect(bal).toBe(0);
    }
  });

  it("returns empty for zero-sum group", () => {
    const balances = new Map([
      ["a", 0],
      ["b", 0],
    ]);
    const txs = greedySettlement(balances, "USD", "g1");
    expect(txs).toHaveLength(0);
  });

  it("single transaction case: one creditor, one debtor", () => {
    const balances = new Map([
      ["a", 5000],
      ["b", -5000],
      ["c", 0],
    ]);
    const txs = greedySettlement(balances, "USD", "g1");
    expect(txs).toHaveLength(1);
    expect(txs[0]?.from_person_id).toBe("b");
    expect(txs[0]?.to_person_id).toBe("a");
    expect(txs[0]?.amount).toBe(5000);
  });

  it("netting eliminates cycles implicitly (balances already netted by computeBalances)", () => {
    // Greedy should handle any net balance set
    const balances = new Map([
      ["a", 3000],
      ["b", -1000],
      ["c", -2000],
    ]);
    const txs = greedySettlement(balances, "USD", "g1");
    const cleared = new Map(balances);
    for (const tx of txs) {
      cleared.set(tx.from_person_id, (cleared.get(tx.from_person_id) ?? 0) + tx.amount);
      cleared.set(tx.to_person_id, (cleared.get(tx.to_person_id) ?? 0) - tx.amount);
    }
    for (const [, bal] of cleared) {
      expect(bal).toBe(0);
    }
  });
});

describe("exactDPSettlement", () => {
  function verifySettlement(balances: Map<string, number>, txs: ReturnType<typeof exactDPSettlement>) {
    const cleared = new Map(balances);
    for (const tx of txs) {
      cleared.set(tx.from_person_id, (cleared.get(tx.from_person_id) ?? 0) + tx.amount);
      cleared.set(tx.to_person_id, (cleared.get(tx.to_person_id) ?? 0) - tx.amount);
    }
    for (const [, bal] of cleared) {
      expect(bal).toBe(0);
    }
  }

  it("settles one creditor and two debtors (same as greedy for n=3)", () => {
    const balances = new Map([
      ["a", 6667],
      ["b", -3333],
      ["c", -3334],
    ]);
    const txs = exactDPSettlement(balances, "USD", "g1");
    verifySettlement(balances, txs);
    expect(txs.length).toBeLessThanOrEqual(2);
  });

  it("returns empty for zero-sum", () => {
    const balances = new Map([
      ["a", 0],
      ["b", 0],
    ]);
    const txs = exactDPSettlement(balances, "USD", "g1");
    expect(txs).toHaveLength(0);
  });

  it("handles 5-person chain with DP", () => {
    const balances = new Map([
      ["a", 4000],
      ["b", 1000],
      ["c", -1500],
      ["d", -2000],
      ["e", -1500],
    ]);
    const txs = exactDPSettlement(balances, "USD", "g1");
    verifySettlement(balances, txs);
    // 5 people: max 4 transactions (greedy), DP should be ≤ 4
    expect(txs.length).toBeLessThanOrEqual(4);
  });

  it("finds optimal split for zero-sum subgroup", () => {
    // a:3000, b:-1000, c:-2000 → zero-sum subgroup
    // d:5000, e:-5000 → zero-sum pair
    // DP should find 2 groups → 3 transactions (1+1+1)
    const balances = new Map([
      ["a", 3000],
      ["b", -1000],
      ["c", -2000],
      ["d", 5000],
      ["e", -5000],
    ]);
    const txs = exactDPSettlement(balances, "USD", "g1");
    verifySettlement(balances, txs);
    expect(txs.length).toBeLessThanOrEqual(3);
  });

  it("falls back to greedy for > 18 people", () => {
    const balances = new Map<string, number>();
    // 20 non-zero people
    for (let i = 0; i < 10; i++) {
      balances.set(`c${i}`, 1000);
      balances.set(`d${i}`, -1000);
    }
    const txs = exactDPSettlement(balances, "USD", "g1");
    verifySettlement(balances, txs);
    // 20 people → greedy, should produce 10 transactions (10 matched pairs)
    expect(txs.length).toBeGreaterThan(0);
  });
});
