import { describe, expect, it } from "vitest";
import { bookedOnly, copyFee, dayOutlook, upcomingSessions, venueChargeLine, weekOutlook } from "./coachOutlook";

const C = (id: string, date: string, hour: number, hours = 1, coachStatus = "accepted", fee?: number) => ({ id, coachId: "m", date, hour, hours, coachStatus, ...(fee != null ? { fee } : {}) });

describe("coach money and outlook", () => {
  it("copy fee: stored fee, else old pay rate × hours", () => {
    expect(copyFee({ fee: 80000, hours: 1 })).toBe(80000);
    expect(copyFee({ fee: 0, payRate: 50000, hours: 1 })).toBe(0);
    expect(copyFee({ payRate: 35000, hours: 2 })).toBe(70000);
    expect(copyFee({ payRate: 0, hours: 2 }, 30000)).toBe(60000);
  });
  it("venue charge line: minus hours × rate, none at 0 hours or ₱0", () => {
    expect(venueChargeLine(3, 10000)).toEqual({ label: "Venue charge, 3 hrs × ₱100.00", amount: -30000, kind: "venue" });
    expect(venueChargeLine(1, 10000)!.label).toBe("Venue charge, 1 hr × ₱100.00");
    expect(venueChargeLine(0, 10000)).toBeNull();
    expect(venueChargeLine(2, 0)).toBeNull();
  });
  it("booked only: accepted bookings that have no order session yet", () => {
    const copies = [C("g1", "2026-12-02", 7), C("g2", "2026-12-02", 9), C("g3", "2026-12-03", 16, 1, "pending"), C("g4", "2026-12-04", 10)];
    const sessions = [{ group: "g1", coachId: "m", date: "2026-12-02", hour: 7 }, { group: null, coachId: "m", date: "2026-12-04", hour: 10 }];
    expect(bookedOnly(copies, sessions).map((c) => c.id)).toEqual(["g2"]);
  });
  it("a booking that later gets an order is not counted twice", () => {
    const copies = [C("g2", "2026-12-02", 9)];
    expect(bookedOnly(copies, [{ group: "g2", coachId: "m", date: "2026-12-02", hour: 9 }])).toEqual([]);
  });
  it("day outlook: session now, the next one, and open hours still ahead", () => {
    const L = [C("a", "2026-12-02", 7), C("b", "2026-12-02", 9), C("x", "2026-12-02", 11, 1, "declined"), C("y", "2026-12-03", 7)];
    const d = dayOutlook(L, [{ from: 7, to: 10 }, { from: 13, to: 16 }], "2026-12-02", 7);
    expect(d.sessions.map((s) => s.id)).toEqual(["a", "b"]);
    expect(d.now?.id).toBe("a");
    expect(d.next?.id).toBe("b");
    expect(d.open).toEqual([{ from: 8, to: 9 }, { from: 13, to: 16 }]);
  });
  it("day outlook on an empty day: nothing now or next, no open hours", () => {
    const d = dayOutlook([], [], "2026-12-02", 8);
    expect(d).toEqual({ sessions: [], now: null, next: null, open: [] });
  });
  it("day outlook for a later day lists all open hours (now hour -1)", () => {
    expect(dayOutlook([C("y", "2026-12-03", 7)], [{ from: 7, to: 10 }], "2026-12-03", -1).open).toEqual([{ from: 8, to: 10 }]);
  });
  it("week outlook: fees, venue charge and what the coach receives", () => {
    const L = [C("a", "2026-12-02", 7, 1, "accepted", 50000), C("b", "2026-12-02", 9, 1, "accepted", 50000), C("c", "2026-12-05", 9, 2, "accepted", 130000), C("p", "2026-12-03", 9, 1, "pending", 80000), C("old", "2026-11-29", 9, 1, "accepted", 50000)];
    expect(weekOutlook(L, "2026-11-30", 10000)).toEqual({ sessions: 3, hours: 4, fees: 230000, charge: 40000, net: 190000 });
  });
  it("upcoming: drops declined and finished, keeps running, soonest first", () => {
    const L = [C("next", "2026-12-05", 8), C("done", "2026-12-04", 8), C("run", "2026-12-04", 9, 2), C("wait", "2026-12-04", 15, 1, "pending"), C("no", "2026-12-04", 16, 1, "declined"), C("past", "2026-12-03", 18)];
    expect(upcomingSessions(L, "2026-12-04", 10).map((c) => c.id)).toEqual(["run", "wait", "next"]);
  });
});
