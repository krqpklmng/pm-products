import { describe, expect, it } from "vitest";
import { blockAt, daysIn, expandOnce, groupOnce, nextDates, SCHEDULE0, type OnceRange } from "./bookings";

const ev: OnceRange = { date: "2026-12-30", until: "2027-01-01", from: 0, to: 24, label: "Cup", courts: [] };
describe("multi-day and skipped blocks", () => {
  it("saves one entry per date, across months and years, and blocks each day", () => {
    const L = expandOnce([ev], () => "g1");
    expect(L.map((b) => [b.date, b.group])).toEqual([["2026-12-30", "g1"], ["2026-12-31", "g1"], ["2027-01-01", "g1"]]);
    expect(L.every((b) => !("until" in b))).toBe(true);
    expect(["2026-12-29", "2026-12-31", "2027-01-02"].map((d) => blockAt({ ...SCHEDULE0, once: L }, d, 9, 2))).toEqual([null, "Cup", null]);
  });
  it("joins back to one range, and leaves changed or ungrouped days apart", () => {
    const L = expandOnce([ev], () => "g1");
    expect(groupOnce(L)).toEqual([{ ...ev, group: "g1" }]);
    expect(groupOnce([L[0]!, { ...L[1]!, to: 12 }, L[2]!])).toHaveLength(3);
    const one = expandOnce([{ ...ev, until: ev.date }], () => "x");
    expect(one).toEqual([{ date: "2026-12-30", from: 0, to: 24, label: "Cup", courts: [] }]);
    expect(groupOnce([...one, { ...one[0]!, date: "2026-12-31" }])).toHaveLength(2);
  });
  it("counts days and lists the next dates of a weekly block", () => {
    expect([daysIn("2026-12-30", "2027-01-01"), daysIn("2026-12-30", "2026-12-29")]).toEqual([3, 0]);
    expect(nextDates([2, 4], "2026-11-24", 3)).toEqual(["2026-11-24", "2026-11-26", "2026-12-01"]);
    expect(nextDates([], "2026-11-24", 3)).toEqual([]);
  });
});