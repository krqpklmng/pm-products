import { describe, expect, it } from "vitest";
import { ownerFindings, type FindingsInput } from "./findings";
import { emptyDay, MONTH_V } from "./month";
import { sumRange, type RangeTotals } from "./owner";

const base = (): RangeTotals => sumRange({ "2026-11": { v: MONTH_V, builtAt: 0, month: "2026-11", days: { "01": emptyDay() }, customers: {}, items: [], pairs: [], promos: [], byCashier: {}, names: {}, extras: [] } }, { from: "2026-11-01", to: "2026-11-01" }, "2026-11-26");
/** Every weekday-hour 7–21 fully booked, except the hours given at the share given (weekday 2 = Tuesday). */
const heat = (t: RangeTotals, w: number, hours: number[], open: number, booked: number) => {
  for (let d = 0; d < 7; d++) for (let h = 7; h < 22; h++) { t.open[d]![h] = 10; t.booked[d]![h] = 10; }
  for (const h of hours) { t.open[w]![h] = open; t.booked[w]![h] = booked; }
  t.openAll = t.open.flat().reduce((s, x) => s + x, 0); t.bookedAll = t.booked.flat().reduce((s, x) => s + x, 0);
  return t;
};
const staff = (voids: number, discounts = 0) => ({ sales: 0, orders: 0, voids, voidValue: 0, discounts, discountValue: discounts * 1000, refunds: 0, refundValue: 0 });
const input = (x: Partial<FindingsInput> & { t?: RangeTotals } = {}): FindingsInput => ({ t: heat(base(), 2, [], 10, 10), days: 14, idle: [], goals: {}, ...x });
const ids = (i: FindingsInput) => ownerFindings(i).map((f) => f.id);

describe("ownerFindings", () => {
  it("no findings under 14 days", () => {
    const t = heat(base(), 2, [13, 14, 15], 100, 10); t.lost.noShow = { n: 9, value: 1 }; t.lost.full = { n: 9, value: 1 }; t.income = 1;
    expect(ownerFindings(input({ t, days: 13, idle: [1, 2, 3].map((n) => ({ name: `x${n}`, stockValue: 1 })), goals: { monthlyIncome: 9e9 } }))).toEqual([]);
  });
  it("slow fires at 3 hours under 25%", () => expect(ids(input({ t: heat(base(), 2, [13, 14, 15], 100, 18) }))).toEqual(["slow"]));
  it("slow ignores 2 hours", () => expect(ids(input({ t: heat(base(), 2, [13, 14], 100, 18) }))).toEqual([]));
  it("slow ignores 25% exactly", () => expect(ids(input({ t: heat(base(), 2, [13, 14, 15], 4, 1) }))).toEqual([]));
  it("slow text", () => {
    expect(ownerFindings(input({ t: heat(base(), 2, [13, 14, 15], 100, 18) }))[0]).toEqual({ id: "slow", icon: "trending_down",
      text: "Tuesdays, 1–4 PM courts are only 18% booked, the slowest block of the week.", action: "Try an off-peak rate or a daytime Open Play." });
  });
  it("noshow 4 vs 5", () => {
    const t = input().t; t.lost.noShow = { n: 4, value: 1 }; expect(ids(input({ t }))).toEqual([]);
    t.lost.noShow = { n: 5, value: 980000 };
    expect(ownerFindings(input({ t }))).toEqual([{ id: "noshow", icon: "event_busy", text: "5 no-shows cost about ₱9,800.00 in court time.", action: "Ask for a deposit on prime-time bookings." }]);
  });
  it("full 4 vs 5", () => {
    const t = input().t; t.lost.full = { n: 4, value: 1 }; expect(ids(input({ t }))).toEqual([]);
    t.lost.full = { n: 5, value: 1 }; expect(ids(input({ t }))).toEqual(["full"]);
  });
  it("dead 2 vs 3", () => {
    const L = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `x${i}`, stockValue: 100000 }));
    expect(ids(input({ idle: L(2) }))).toEqual([]);
    expect(ownerFindings(input({ idle: L(3) }))[0]!.text).toBe("3 store items haven't sold in 30 days, ₱3,000.00 tied up in stock.");
  });
  it("goal income at 89% fires, 90% doesn't", () => {
    const t = input().t; t.income = 186900; expect(ids(input({ t, goals: { monthlyIncome: 450000 } }))).toEqual(["goal"]);
    t.income = 189000; expect(ids(input({ t, goals: { monthlyIncome: 450000 } }))).toEqual([]);
  });
  it("goal utilization at 53% of a 60% goal fires", () => {
    const t = input().t; t.openAll = 100; t.bookedAll = 53;
    expect(ownerFindings(input({ t, goals: { utilizationPct: 60 } }))[0]).toMatchObject({ id: "goal", text: "Courts are 53% used, under the 60% goal." });
  });
  it("voids needs both 2x and 5+", () => {
    const t = input().t; t.staff = { A: staff(4), B: staff(0), C: staff(0) }; expect(ids(input({ t }))).toEqual([]);
    t.staff = { Jun: staff(11), B: staff(2), C: staff(2) };
    expect(ownerFindings(input({ t }))[0]).toEqual({ id: "voids", icon: "report", text: "Jun has 11 voids, over twice the team average.", action: "Review them with Jun." });
  });
  it("at most 5, in order", () => {
    const t = heat(base(), 2, [13, 14, 15], 100, 10); t.lost.noShow = { n: 9, value: 1 }; t.lost.full = { n: 9, value: 1 }; t.income = 1; t.staff = { Jun: staff(11), B: staff(2), C: staff(2) };
    expect(ids(input({ t, idle: [1, 2, 3].map((n) => ({ name: `x${n}`, stockValue: 1 })), goals: { monthlyIncome: 450000 } }))).toEqual(["goal", "noshow", "full", "voids", "slow"]);
  });
});
