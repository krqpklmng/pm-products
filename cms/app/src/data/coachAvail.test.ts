import { describe, expect, it } from "vitest";
import type { AvailSeries } from "@pm/shared";
import { bookedConflicts } from "./coachAvailPure";

const A: AvailSeries = { id: "a", coachId: "m", name: null, days: [1, 3, 5], ranges: [{ from: 6, to: 10 }], autoAccept: true, start: "2026-12-07", end: null, color: "g", exceptions: { "2026-12-25": { off: true } } };
describe("booked sessions outside availability", () => {
  it("flags a session on a day off", () => expect(bookedConflicts([A], [{ date: "2026-12-25", hour: 6, hours: 1 }])).toEqual([{ date: "2026-12-25", hour: 6 }]));
  it("a session inside the hours is fine", () => expect(bookedConflicts([A], [{ date: "2026-12-09", hour: 8, hours: 2 }])).toEqual([]));
  it("flags a session that runs past the hours", () => expect(bookedConflicts([A], [{ date: "2026-12-09", hour: 9, hours: 2 }])).toEqual([{ date: "2026-12-09", hour: 9 }]));
});

import { publicWrite } from "./coachAvailPure";
describe("public coach copy writes", () => {
  const P = { id: "m", name: "Coach Migs", uid: "u", email: "m@x.co", active: true, bookable: true, clientRate: 100000, payRate: 70000, intro: "", color: "#000" };
  it("a coach writes only their schedules", () => expect(Object.keys(publicWrite(P, [A], false).data).sort()).toEqual(["series"]));
  it("staff write the whole public profile; a turned-off coach is not bookable", () => {
    expect(publicWrite(P, [A], true).data).toMatchObject({ name: "Coach Migs", bookable: true });
    expect("clientRate" in publicWrite(P, [A], true).data).toBe(false);
    expect(publicWrite({ ...P, active: false }, [A], true).data).toMatchObject({ bookable: false });
    expect("payRate" in publicWrite(P, [A], true).data).toBe(false);
  });
});
