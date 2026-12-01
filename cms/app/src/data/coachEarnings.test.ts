import { describe, expect, it } from "vitest";
import { earningsCopy } from "./coachEarningsPure";

const s = { key: "o1:l1", orderId: "o1", orderNo: "x-1", coachId: "m", coachName: "Coach Migs", date: "2026-12-09", hour: 16, hours: 2, qty: 1, client: "Tan", product: "Clinic", fee: 140000, clientUnpaid: true, flag: "Client paid ₱1,000.00 instead of ₱2,400.00" };
const p = { coachId: "m", weekStart: "2026-12-07", weekEnd: "2026-12-13", status: "final" as const, total: 160000, sessions: [s], adjustments: [{ label: "Bonus", amount: 20000 }] };

describe("coach earnings copy", () => {
  it("has the coach's pay, never the client's payment or price notes", () => {
    const e = earningsCopy(p, 100000);
    expect(e).toMatchObject({ coachId: "m", weekStart: "2026-12-07", status: "final", total: 160000, paid: 100000, adjustments: [{ label: "Bonus", amount: 20000 }] });
    expect(e.sessions).toEqual([{ date: "2026-12-09", hour: 16, hours: 2, client: "Tan", product: "Clinic", fee: 140000 }]);
    for (const x of e.sessions) for (const k of ["clientUnpaid", "flag", "orderId", "orderNo"]) expect(k in x).toBe(false);
  });
});
