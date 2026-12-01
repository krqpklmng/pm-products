import { describe, expect, it } from "vitest";
import { coachLimit, coachLimitUsed, coachLinePrice, toCoachPublic, type CoachProfile } from "./coachProfile";
import type { AvailSeries } from "./coachAvail";

const P: CoachProfile = { id: "m", name: "Coach Migs", uid: "u1", email: "migs@x.ph", active: true, bookable: true, clientRate: 100000, payRate: 70000, intro: "Beginners", color: "#15803d" };
const S: AvailSeries = { id: "a", coachId: "m", name: null, days: [1], ranges: [{ from: 6, to: 10 }], autoAccept: true, start: "2026-12-07", end: null, color: "#15803d", exceptions: {} };

describe("coach profile", () => {
  it("public copy drops pay rate, email and login", () => {
    const pub = toCoachPublic(P, [S]);
    expect(pub).toMatchObject({ name: "Coach Migs", clientRate: 100000, bookable: true });
    for (const k of ["payRate", "email", "uid"]) expect(k in pub).toBe(false);
    expect("coachId" in pub.series[0]!).toBe(false);
  });
  it("line price = base + client rate × hours", () => expect(coachLinePrice(40000, { clientRate: 100000, hours: 1 })).toBe(140000));
  it("coach limit defaults to 3", () => { expect(coachLimit({ staff: 5 })).toBe(3); expect(coachLimit({ staff: 5, coaches: 10 })).toBe(10); expect(coachLimit(null)).toBe(3); });
  it("limit counts active profiles", () => expect(coachLimitUsed([{ active: true }, { active: false }, { active: true }])).toBe(2));
});
