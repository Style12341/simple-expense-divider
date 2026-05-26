import { describe, it, expect } from "vitest";
import { equalSplit, manualSplit, percentageSplit, weightSplit } from "./splits";

describe("equalSplit", () => {
  it("splits 100 among 3 with deterministic remainder", () => {
    const result = equalSplit(10000, ["a", "b", "c"]);
    // Sorted: a, b, c. 10000/3 = 3333 remainder 1 → a gets +1
    expect(result).toEqual({ a: 3334, b: 3333, c: 3333 });
  });

  it("sum equals amount exactly", () => {
    const result = equalSplit(1099, ["x", "y", "z"]);
    const total = Object.values(result).reduce((s, v) => s + v, 0);
    expect(total).toBe(1099);
  });

  it("is deterministic", () => {
    const r1 = equalSplit(100, ["b", "a", "c"]);
    const r2 = equalSplit(100, ["b", "a", "c"]);
    expect(r1).toEqual(r2);
  });

  it("single debtor gets full amount", () => {
    expect(equalSplit(500, ["a"])).toEqual({ a: 500 });
  });

  it("throws on empty debtors", () => {
    expect(() => equalSplit(100, [])).toThrow("Must have at least one debtor");
  });

  it("throws on non-positive amount", () => {
    expect(() => equalSplit(0, ["a"])).toThrow("Amount must be positive");
  });

  it("handles even split with no remainder", () => {
    const result = equalSplit(300, ["a", "b", "c"]);
    expect(result).toEqual({ a: 100, b: 100, c: 100 });
  });
});

describe("manualSplit", () => {
  it("accepts valid allocation", () => {
    const result = manualSplit(10000, { a: 6000, b: 4000 });
    expect(result).toEqual({ a: 6000, b: 4000 });
  });

  it("rejects mismatched total", () => {
    expect(() => manualSplit(10000, { a: 5000, b: 4000 })).toThrow("does not match");
  });

  it("rejects negative allocation", () => {
    expect(() => manualSplit(100, { a: 150, b: -50 })).toThrow("Invalid allocation");
  });
});

describe("percentageSplit", () => {
  it("splits $200 into 60/40", () => {
    const result = percentageSplit(20000, { b: 60, c: 40 });
    expect(result.b).toBe(12000);
    expect(result.c).toBe(8000);
    const total = Object.values(result).reduce((s, v) => s + v, 0);
    expect(total).toBe(20000);
  });

  it("rejects percentages not summing to 100", () => {
    expect(() => percentageSplit(100, { a: 50, b: 40 })).toThrow("must be 100");
  });
});

describe("weightSplit", () => {
  it("splits $100 by weights 3:1", () => {
    const result = weightSplit(10000, { a: 3, b: 1 });
    // a should get 7500, b 2500
    expect(result.a).toBe(7500);
    expect(result.b).toBe(2500);
    const total = Object.values(result).reduce((s, v) => s + v, 0);
    expect(total).toBe(10000);
  });

  it("handles integer division with remainder", () => {
    const result = weightSplit(100, { a: 1, b: 1 });
    const total = Object.values(result).reduce((s, v) => s + v, 0);
    expect(total).toBe(100);
  });

  it("rejects non-positive weights", () => {
    expect(() => weightSplit(100, { a: 0, b: 1 })).toThrow("positive");
  });
});
