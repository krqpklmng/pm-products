import { describe, expect, it } from "vitest";
import type { RunLine } from "@pm/shared";
import { adjTotal, earnings, holidayPay, parsePesos, runTotals } from "./runPure";

const line = (o: Partial<RunLine>): RunLine => ({ personId: "p", personName: "A", designation: "", rate: 8000, mult: {} as RunLine["mult"], buckets: [], minutes: 0, adjustments: [], gross: 0, net: 0, expenseId: null, ...o });

describe("runPure", () => {
  it("earnings rate = round(amount / minutes * 60), skipping empty buckets", () => {
    const l = line({ buckets: [{ key: "ordinary", minutes: 90, mult: 1, amount: 12000 }, { key: "night", minutes: 0, mult: 1.1, amount: 0 }, { key: "rest", minutes: 7, mult: 1.3, amount: 121 }] });
    expect(earnings(l, (k) => k)).toEqual([
      { key: "ordinary", label: "ordinary", minutes: 90, rate: 8000, amount: 12000 },
      { key: "rest", label: "rest", minutes: 7, rate: 1037, amount: 121 },
    ]);
  });
  it("holiday pay is hours x rate", () => { expect(holidayPay(8, 7000)).toBe(56000); expect(holidayPay(2.5, 7001)).toBe(17503); });
  it("parses pesos", () => { expect(parsePesos("1,250.5")).toBe(125050); expect(parsePesos("0")).toBeNull(); expect(parsePesos("abc")).toBeNull(); expect(parsePesos("")).toBeNull(); });
  it("totals", () => {
    const a = line({ minutes: 60, gross: 100, net: 50, adjustments: [{ label: "x", amount: -50 }] }), b = line({ minutes: 30, gross: 200, net: 260, adjustments: [{ label: "y", amount: 60 }] });
    expect(adjTotal(a.adjustments)).toBe(-50);
    expect(runTotals([a, b])).toEqual({ hours: 90, gross: 300, adj: 10, net: 310 });
  });
});
