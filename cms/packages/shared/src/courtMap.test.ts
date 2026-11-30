import { describe, expect, it } from "vitest";
import { SCHEDULE0, slotId } from "./bookings";
import { courtMap, courtStates } from "./courtMap";

describe("court map", () => {
  it.each([1, 2, 3, 4, 5, 8, 12])("draws %i courts without overlap", (n) => {
    const m = courtMap(n);
    expect(m.courts.map((c) => c.court)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    m.courts.forEach((a, i) => m.courts.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= m.W || Math.abs(a.y - b.y) >= m.D).toBe(true)));
    m.courts.forEach((c) => expect(c.x + m.W < m.X && c.y + m.D < m.Y).toBe(true));
  });
});

describe("court states", () => {
  const base = { sch: SCHEDULE0, taken: new Set<string>(), date: "2026-11-26", courts: 2, hours: [9, 10], pick: { hour: 9, court: 1, hours: 2 } };
  const labels = (i: Parameters<typeof courtStates>[0]) => courtStates(i).map((c) => c.label);
  it("single", () => expect(labels(base)).toEqual(["Yours", "Free"]));
  it("a pick that was just taken is not yours", () => expect(labels({ ...base, taken: new Set([slotId("2026-11-26", 10, 1)]) })).toEqual(["Taken", "Free"]));
  it("blocks are events", () => expect(labels({ ...base, pick: { hour: 9, court: 2, hours: 2 }, sch: { ...SCHEDULE0, once: [{ date: "2026-11-26", from: 9, to: 10, courts: [1] }] } })).toEqual(["Event", "Yours"]));
  it("no time yet", () => expect(labels({ ...base, pick: null })).toEqual(["2 free", "2 free"]));
  it("no hours left", () => expect(labels({ ...base, pick: null, hours: [] })).toEqual(["Taken", "Taken"]));
  it("multiple", () => expect(labels({ ...base, pick: null, cells: new Set(["1:9", "1:10"]) })).toEqual(["2 hrs", "2 free"]));
  it("multiple, one hour", () => expect(labels({ ...base, pick: null, cells: new Set(["2:9"]) })).toEqual(["2 free", "1 hr"]));
});
