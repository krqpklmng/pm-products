import { describe, expect, it } from "vitest";
import { manilaHour, productsSold, salesPace, todayInsights, todaySessions, type InsightInput } from "./today";

const at = (t: string) => Date.parse(`2026-11-25T${t}:00+08:00`);
const sess = (code: string, day: string, hour: number, counts = "") => ({ code, day, hour, start: `2026-11-25T${String(hour).padStart(2, "0")}:00:00+08:00`, title: code, counts });
const base: InsightInput = { now: at("17:40"), weekday: "Wednesday", open: 6, close: 22, sales: 2_257_000, pace: null, sessions: [], unpaidOther: { amount: 0, count: 0 }, products: [], freeByHour: [], pendingOnline: 0, voids: { count: 0, amount: 0 }, received: 2_012_000, expenses: 0 };
const ids = (x: Partial<InsightInput>) => todayInsights({ ...base, ...x }).map((i) => i.id);

describe("today's numbers", () => {
  it("reads the hour in Manila", () => expect(manilaHour(at("17:30"))).toBe(17.5));
  it("lets clients go over the slots", () => {
    const slots = [...Array(36)].map((_, i) => ({ session: "E", name: `p${i}`, payMethod: i < 4 ? "charge" : i < 6 ? "voucher" : "cash", settled: i === 0 }));
    const [e] = todaySessions({ dateKey: "20261125", sessions: [sess("E", "20261125", 18, "40 Confirmed · 18 Waitlisted")], limits: { E: { cap: 32, day: "20261125", title: "E", hour: 18, start: "" } }, slots, orders: [{ status: "paid", total: 15000, openPlay: { key: "20261125_E_x" } }, { status: "void", total: 15000, openPlay: { session: "E" } }] });
    expect(e).toMatchObject({ cap: 32, clients: 36, over: 4, unpaid: 3, free: 2, paid: 31, confirmed: 40, waitlisted: 18, sales: 15000 });
  });
  it("keeps finished sessions and leaves out other days", () => {
    const L = todaySessions({ dateKey: "20261125", sessions: [sess("T", "20261126", 7)], limits: { M: { cap: 20, day: "20261125", title: "Morning", hour: 7, start: "2026-11-25T07:00:00+08:00" } }, slots: [{ session: "T" }, { session: "X", label: "Walk in" }], orders: [] });
    expect(L.map((s) => [s.title, s.cap, s.clients])).toEqual([["Morning", 20, 0], ["Walk in", null, 1]]);
  });
  it("counts products only", () => {
    expect(productsSold([{ status: "paid", subtotal: 10000, total: 8000, items: [{ name: "Water", productId: "w", qty: 2, lineTotal: 5000 }, { name: "Court Rental", lineTotal: 5000 }] }, { status: "paid", subtotal: 100, total: 100, items: [{ name: "Monthly", plan: {}, lineTotal: 100 }] }, { status: "void", total: 1, items: [{ name: "Water", productId: "w", qty: 9 }] }]))
      .toEqual([{ name: "Water", productId: "w", qty: 2, sales: 4000 }]);
  });
  it("compares pace with open days only", () => {
    const d = [{ hour: 10, total: 100 }, { hour: 20, total: 100 }];
    expect(salesPace(150, 12, [d, d, []])).toEqual({ usualNow: 100, usualDay: 200, projected: 300, days: 2 });
    expect(salesPace(150, 12, [d])).toBeNull();
    expect(salesPace(50, 8, [d, d])!.projected).toBeNull();
  });
});

describe("insights", () => {
  const s = { code: "E", title: "Evening", hour: 18, start: "2026-11-25T18:00:00+08:00", cap: 32, clients: 36, paid: 30, unpaid: 4, free: 2, over: 4, confirmed: 32, waitlisted: 0, sales: 0 };
  it("puts the urgent ones first", () => expect(ids({ sessions: [s], pace: { usualNow: 1_930_000, usualDay: 2_380_000, projected: 2_780_000, days: 4 } })).toEqual(["over-E", "pay-E", "ahead"]));
  it("changes its advice once the session is over", () => expect(todayInsights({ ...base, now: at("22:30"), sessions: [s] })[1]).toMatchObject({ id: "over-E", kind: "check" }));
  it("spots a waitlist and open slots", () => {
    expect(ids({ sessions: [{ ...s, over: 0, unpaid: 0, clients: 20, waitlisted: 18 }] })).toEqual(["wait-E"]);
    expect(ids({ sessions: [{ ...s, over: 0, unpaid: 0, clients: 5, confirmed: 8 }] })).toEqual(["low-E"]);
  });
  it("warns before stock runs out, only when it is tracked", () => {
    const p = { name: "Gatorade", productId: "g", qty: 18, sales: 1, stock: 6 };
    expect(ids({ products: [p] })).toContain("low-g");
    expect(ids({ products: [{ ...p, stock: 40 }] })).not.toContain("low-g");
    expect(ids({ products: [{ ...p, stock: null }] })).toEqual(["top"]);
    expect(ids({ products: [{ ...p, stock: 0 }] })).toContain("out-g");
  });
  it("finds the longest empty stretch, up to now", () => {
    const f = (e: number[]) => Array.from({ length: 16 }, (_, k) => ({ hour: k + 6, cap: 4, free: e.includes(k + 6) ? 4 : 0 }));
    expect(todayInsights({ ...base, freeByHour: f([8, 12, 13, 14]) })[0]!.title).toBe("No courts booked from 12 PM to 3 PM");
    expect(ids({ freeByHour: f([8]) })).toEqual([]);
    expect(todayInsights({ ...base, freeByHour: f([15, 16]) })[0]!.title).toBe("No courts booked from 3 PM to 5 PM");
  });
  it("flags voids and heavy expenses, and says so when the day is empty", () => {
    expect(ids({ voids: { count: 3, amount: 900 }, expenses: 2_100_000 })).toEqual(["voids", "exp"]);
    expect(ids({ sales: 0, received: 0 })).toEqual(["none"]);
  });
});
