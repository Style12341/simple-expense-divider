import { describe, it, expect } from "vitest";
import { greedySettlement } from "./settlement";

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
      expect(tx.status).toBe("pending");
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
