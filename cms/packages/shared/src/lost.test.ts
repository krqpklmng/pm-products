import { describe, expect, it } from "vitest";
import { canNoShow, canUndoNoShow, isLate, lostDocs, noShowPatch } from "./lost";

const s = (hour: number, court = 1, group = "g") => ({ id: `2026-12-01_${hour}_c${court}`, date: "2026-12-01", hour, court, group, customerName: "Ana", source: "online" });

describe("lost bookings", () => {
  it("one doc per run", () => expect(lostDocs([s(18), s(19)], "cancelled", "Rain", new Date("2026-12-01T10:00:00+08:00"), 50000)).toEqual([
    expect.objectContaining({ kind: "cancelled", date: "2026-12-01", dateKey: "20261201", hour: 18, hours: 2, court: 1, reason: "Rain", leadHours: 8, value: 100000, source: "online", customerName: "Ana", customerId: null, orderId: null })]));
  it("two groups give two docs", () => expect(lostDocs([s(18, 1, "a"), s(18, 2, "b")], "declined", null, new Date(), 0)).toHaveLength(2));
  it("same group, a gap in hours, gives two runs", () => expect(lostDocs([s(9), s(11)], "cancelled", null, new Date(), 0).map((d) => d.hour)).toEqual([9, 11]));
  it("walk-in when not online", () => expect(lostDocs([{ ...s(9), source: undefined }], "cancelled", null, new Date(), 0)[0]!.source).toBe("walk-in"));
  it("late under 24 hours", () => {
    expect(isLate({ kind: "cancelled", leadHours: 23.9 })).toBe(true);
    expect(isLate({ kind: "cancelled", leadHours: 24 })).toBe(false);
    expect(isLate({ kind: "declined", leadHours: 1 })).toBe(false);
  });
  it("negative lead when cancelled after start", () => expect(lostDocs([s(9)], "cancelled", null, new Date("2026-12-01T10:30:00+08:00"), 0)[0]!.leadHours).toBe(-1.5));
});

describe("no-show", () => {
  const at = (s: string) => new Date(`${s}+08:00`);
  it("one patch per slot", () => expect(noShowPatch([{ id: "a" }, { id: "b" }], true, "u", "Ana").map((p) => p.id)).toEqual(["a", "b"]));
  it("patch carries who", () => expect(noShowPatch([{ id: "a" }], true, "u", "Ana")[0]!.patch.noShow).toMatchObject({ by: "u", byName: "Ana" }));
  it("undo clears it", () => expect(noShowPatch([{ id: "a" }], false, "u", null)[0]!.patch).toEqual({ noShow: null }));
  it("not before the start", () => expect(canNoShow({ date: "2026-12-01", hour: 18, status: "reserved" }, at("2026-12-01T17:59:00"))).toBe(false));
  it("after the start", () => expect(canNoShow({ date: "2026-12-01", hour: 18, status: "reserved" }, at("2026-12-01T18:05:00"))).toBe(true));
  it("never for pending requests", () => expect(canNoShow({ date: "2026-12-01", hour: 18, status: "pending" }, at("2026-12-01T19:00:00"))).toBe(false));
  it("undo only the same day", () => {
    expect(canUndoNoShow(at("2026-12-01T18:30:00"), at("2026-12-01T23:59:00"))).toBe(true);
    expect(canUndoNoShow(at("2026-12-01T18:30:00"), at("2026-12-02T00:01:00"))).toBe(false);
  });
});
