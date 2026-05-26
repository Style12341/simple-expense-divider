import { describe, it, expect } from "vitest";
import { validateMoneyInteger, validateExpense, validateGroup, validatePerson } from "./validation";
import type { ExpensePayer, ExpenseDebtor } from "./types";

describe("validateMoneyInteger", () => {
  it("accepts integer", () => {
    expect(validateMoneyInteger(1050)).toBe(1050);
  });

  it("rejects float", () => {
    expect(() => validateMoneyInteger(10.5)).toThrow("integer");
  });

  it("rejects NaN", () => {
    expect(() => validateMoneyInteger(NaN)).toThrow("finite");
  });

  it("rejects negative", () => {
    expect(() => validateMoneyInteger(-1)).toThrow("negative");
  });
});

describe("validateGroup", () => {
  it("accepts valid name", () => {
    expect(validateGroup("Trip")).toBeNull();
  });

  it("rejects empty name", () => {
    expect(validateGroup("")).toBe("Group name is required");
  });

  it("rejects whitespace-only name", () => {
    expect(validateGroup("   ")).toBe("Group name is required");
  });
});

describe("validatePerson", () => {
  it("accepts valid person", () => {
    const errors = validatePerson("Alice", "g1", []);
    expect(errors).toHaveLength(0);
  });

  it("rejects empty name", () => {
    const errors = validatePerson("", "g1", []);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]?.field).toBe("name");
  });

  it("warns on duplicate name (SHOULD, not MUST)", () => {
    const errors = validatePerson("Alice", "g1", [
      { id: "p1", name: "Alice", deleted_at: undefined },
    ]);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]?.message).toContain("already exists");
  });

  it("ignores soft-deleted duplicates", () => {
    const errors = validatePerson("Alice", "g1", [
      { id: "p1", name: "Alice", deleted_at: "2024-01-01" },
    ]);
    expect(errors).toHaveLength(0);
  });
});

describe("validateExpense", () => {
  const validPayers: ExpensePayer[] = [
    { expense_id: "e1", person_id: "p1", amount_paid: 10000 },
  ];
  const validDebtors: ExpenseDebtor[] = [
    { expense_id: "e1", person_id: "p1", amount_owed: 5000, source: "direct" },
    { expense_id: "e1", person_id: "p2", amount_owed: 5000, source: "direct" },
  ];

  it("accepts valid expense", () => {
    const result = validateExpense({ amount: 10000 }, validPayers, validDebtors);
    expect(result.valid).toBe(true);
  });

  it("rejects payer total mismatch", () => {
    const result = validateExpense({ amount: 10000 }, [
      { expense_id: "e1", person_id: "p1", amount_paid: 5000 },
    ], validDebtors);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain("Payer total");
  });

  it("rejects debtor total mismatch", () => {
    const result = validateExpense({ amount: 10000 }, validPayers, [
      { expense_id: "e1", person_id: "p1", amount_owed: 3000, source: "direct" },
    ]);
    expect(result.valid).toBe(false);
    expect(result.errors[0]).toContain("Debtor total");
  });

  it("rejects zero amount", () => {
    const result = validateExpense({ amount: 0 }, validPayers, validDebtors);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("positive"))).toBe(true);
  });

  it("rejects empty payers", () => {
    const result = validateExpense({ amount: 10000 }, [], validDebtors);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("payer"))).toBe(true);
  });

  it("rejects empty debtors", () => {
    const result = validateExpense({ amount: 10000 }, validPayers, []);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("debtor"))).toBe(true);
  });
});
