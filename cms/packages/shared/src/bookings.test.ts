import { describe, expect, it } from "vitest";
import { blockAt, blockedAll, blockedFor, bookHrs, closureAt, groupOnce, guessReason, courtCount, bookingGroups, hourLabel, isFree, runsOf, slotId, slotIds, SCHEDULE0, type Schedule } from "./bookings";

const sch: Schedule = { ...SCHEDULE0, open: 7, close: 22,
  blocks: [{ id: "op", label: "Open Play", days: [1], from: 16, to: 20, courts: [] }, { id: "c3", label: "Clinic", days: [1], from: 9, to: 10, courts: [3] }],
  once: [{ date: "2026-11-24", from: 7, to: 9, label: "Maintenance", courts: [1] }], skips: [{ date: "2026-11-30", blockId: "op" }] };

describe("court bookings (V1 rules)", () => {
  it("ids and labels", () => {
    expect(slotId("2026-11-23", 7, 2)).toBe("2026-11-23_07_c2");
    expect(slotIds("2026-11-23", 21, 1, 2)).toEqual(["2026-11-23_21_c1", "2026-11-23_22_c1"]);
    expect(hourLabel(0)).toBe("12 AM"); expect(hourLabel(13)).toBe("1 PM"); expect(hourLabel(12)).toBe("12 PM");
  });
  it("weekly blocks, one-date blocks, skips, per-court blocks", () => {
    expect(blockAt(sch, "2026-11-23", 17)).toBe("Open Play"); // Monday
    expect(blockAt(sch, "2026-11-30", 17)).toBeNull(); // skipped
    expect(blockAt(sch, "2026-11-23", 9, 3)).toBe("Clinic");
    expect(blockAt(sch, "2026-11-23", 9, 2)).toBeNull();
    expect(blockedFor(sch, "2026-11-23", 15, 2, 1)).toBe("Open Play");
    expect(blockedAll(sch, "2026-11-24", 7, 1, 4)).toBeNull(); // only court 1 closed
    expect(blockedAll(sch, "2026-11-23", 16, 1, 4)).toBe("Open Play");
  });
  it("free = inside hours, not taken, coach free; managers may book blocked hours", () => {
    const taken = new Set(["2026-11-23_10_c1"]), coach = new Set(["2026-11-23_12_kA"]);
    const q = { sch, taken, coachTaken: coach, override: false };
    expect(isFree({ ...q, date: "2026-11-23", hour: 9, court: 1, hours: 1 })).toBe(true);
    expect(isFree({ ...q, date: "2026-11-23", hour: 9, court: 1, hours: 2 })).toBe(false);
    expect(isFree({ ...q, date: "2026-11-23", hour: 21, court: 1, hours: 2 })).toBe(false); // past closing
    expect(isFree({ ...q, date: "2026-11-23", hour: 16, court: 1, hours: 1 })).toBe(false);
    expect(isFree({ ...q, override: true, date: "2026-11-23", hour: 16, court: 1, hours: 1 })).toBe(true);
    expect(isFree({ ...q, date: "2026-11-23", hour: 12, court: 2, hours: 1, coachId: "A" })).toBe(false);
  });
  it("court-rental hours of an item", () => {
    expect(bookHrs({ name: "Court Rental 1 hr" })).toBe(1);
    expect(bookHrs({ name: "Coaching", type: "package", components: [{ name: "Court rental", qty: 2 }, { name: "Coach fee", qty: 1 }] })).toBe(2);
    expect(bookHrs({ name: "Iced tea" })).toBe(0);
  });
  it("court count: venue setting capped by the license", () => {
    expect(courtCount({ courtCount: 6 }, 4)).toBe(4);
    expect(courtCount({}, undefined)).toBe(4);
    expect(courtCount({ courtCount: 3 }, 8)).toBe(3);
  });
  it("selected cells become runs; slots group into bookings", () => {
    expect(runsOf(new Set(["2:9", "2:10", "1:9", "2:12"]))).toEqual([{ court: 1, hour: 9, hours: 1 }, { court: 2, hour: 9, hours: 2 }, { court: 2, hour: 12, hours: 1 }]);
    const g = bookingGroups([{ id: "b", group: "g1", hour: 10 }, { id: "a", group: "g1", hour: 9 }, { id: "c", group: "g2", hour: 9 }]);
    expect(g.map((x) => x.map((s) => s.id))).toEqual([["a", "b"], ["c"]]);
  });
});

describe("closure reasons", () => {
  const S = (p: Partial<Schedule>): Schedule => ({ ...SCHEDULE0, ...p });
  it("guesses from the label", () => {
    expect(guessReason("Rain delay")).toBe("rain");
    expect(guessReason("Court resurfacing")).toBe("repair");
    expect(guessReason("Open Play")).toBe("other");
  });
  it("an explicit reason wins over the guess", () => expect(closureAt(S({ once: [{ date: "2026-12-01", from: 8, to: 10, label: "Rain", reason: "private" }] }), "2026-12-01", 9)).toBe("private"));
  it("guesses when no reason is set", () => expect(closureAt(S({ once: [{ date: "2026-12-01", from: 8, to: 10, label: "Typhoon" }] }), "2026-12-01", 9)).toBe("rain"));
  it("a once block wins over a weekly block", () => expect(closureAt(S({ blocks: [{ id: "w", label: "League", days: [2], from: 0, to: 24, reason: "event" }], once: [{ date: "2026-12-01", from: 8, to: 10, label: "x", reason: "repair" }] }), "2026-12-01", 9)).toBe("repair"));
  it("weekly block reason", () => expect(closureAt(S({ blocks: [{ id: "w", label: "League", days: [2], from: 0, to: 24 }] }), "2026-12-01", 15)).toBe("event"));
  it("null when nothing blocks", () => expect(closureAt(S({}), "2026-12-01", 9)).toBeNull());
  it("grouping keeps days with different reasons apart", () => expect(groupOnce([{ date: "2026-12-01", from: 0, to: 24, group: "g", reason: "rain" }, { date: "2026-12-02", from: 0, to: 24, group: "g", reason: "repair" }])).toHaveLength(2));
});
