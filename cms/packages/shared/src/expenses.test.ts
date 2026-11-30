import { describe, expect, it } from "vitest";
import { expBalance, expStatus, recDue, recPlan, recStart, ymAdd } from "./expenses";

describe("expenses (V1 rules)", () => {
  it("balance and status", () => {
    expect(expBalance({ amount: 1000, paid: 300 })).toBe(700);
    expect(expStatus(1000, 0)).toBe("unpaid"); expect(expStatus(1000, 400)).toBe("partial"); expect(expStatus(1000, 1000)).toBe("paid");
  });
  it("recurring due dates clamp to month end", () => {
    expect(ymAdd("2026-12", 1)).toBe("2027-01");
    expect(recDue(31, "2026-02")).toBe("2026-02-28");
    expect(recDue(5, "2026-11")).toBe("2026-11-05");
    expect(recStart(30, "2026-11-23")).toBe("2026-11");
    expect(recStart(5, "2026-11-23")).toBe("2026-12");
  });
  it("adds bills up to 3 months, lead days before due", () => {
    expect(recPlan({ dueDay: 28, lastMonth: null, startMonth: "2026-11" }, "2026-11-23", 5)).toEqual([{ month: "2026-11", due: "2026-11-28" }]);
    expect(recPlan({ dueDay: 28, lastMonth: null, startMonth: "2026-11" }, "2026-11-20", 5)).toEqual([]);
    expect(recPlan({ dueDay: 1, lastMonth: "2026-07", startMonth: "2026-06" }, "2026-11-23", 5).map((x) => x.month)).toEqual(["2026-08", "2026-09", "2026-10"]);
  });
});
