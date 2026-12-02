import { describe, expect, it } from "vitest";
import type { AvailSeries } from "@pm/shared";
import { coachCopy, coachingCharge, moveResetsCoach, COACH_COPY_KEYS } from "./coachBookingsPure";

const slot = (hour: number, x: Record<string, unknown> = {}) => ({ id: `2026-12-09_${String(hour).padStart(2, "0")}_c2`, date: "2026-12-09", hour, court: 2, group: "g1", kind: "coaching" as const, status: "pending" as const,
  product: "Private lesson", coachId: "m", coachName: "Coach Migs", customerName: "Paolo Cruz", phone: "0917", email: "p@x.co", price: 140000, payRef: "123", note: "First time", coachStatus: "pending" as const, ...x });
const A: AvailSeries = { id: "a", coachId: "m", name: null, days: [3], ranges: [{ from: 6, to: 8 }], autoAccept: false, start: "2026-12-01", end: null, color: "g", exceptions: {} };
const B: AvailSeries = { ...A, id: "b", ranges: [{ from: 18, to: 20 }], autoAccept: true };

describe("coach-safe booking copy", () => {
  it("one copy per booking, only the coach-safe keys, with the coach fee from the booking", () => {
    const c = coachCopy([slot(8, { coachFee: 80000 }), slot(7, { coachFee: 80000 })], 70000)!;
    expect(Object.keys(c).sort()).toEqual([...COACH_COPY_KEYS].filter((k) => k !== "createdAt").sort());
    expect(c).toMatchObject({ coachId: "m", date: "2026-12-09", hour: 7, hours: 2, court: 2, slots: ["2026-12-09_07_c2", "2026-12-09_08_c2"], clientName: "Paolo Cruz", coachStatus: "pending", fee: 80000 });
    for (const k of ["price", "phone", "email", "payRef", "status"]) expect(k in c).toBe(false);
  });
  it("a booking made before packages had a fee uses the fallback", () => expect(coachCopy([slot(7)], 70000)!.fee).toBe(70000));
  it("no coach, no copy", () => expect(coachCopy([slot(7, { coachId: null })], 0)).toBeNull());
});

describe("moving a coaching booking", () => {
  const prev = { date: "2026-12-09", hour: 6, coachId: "m" };
  it("same time and coach keeps it accepted", () => expect(moveResetsCoach(prev, prev, 1, [A], false)).toBe("accepted"));
  it("to hours the coach confirms → pending", () => expect(moveResetsCoach(prev, { ...prev, hour: 7 }, 1, [A], false)).toBe("pending"));
  it("to auto-accept hours → accepted", () => expect(moveResetsCoach(prev, { ...prev, hour: 18 }, 1, [A, B], false)).toBe("accepted"));
  it("manager approved for the coach → accepted", () => expect(moveResetsCoach(prev, { ...prev, hour: 7 }, 1, [A], true)).toBe("accepted"));
});

import { answerPatches } from "./coachBookingsPure";
describe("answering a coaching request", () => {
  it("accept never changes the booking's payment/approval status", () => {
    const p = answerPatches(true, { uid: "u1", name: "Coach Migs", staff: false }, null);
    expect(p.slot).toEqual({ coachStatus: "accepted", coachAnsweredBy: "u1", coachAnsweredByName: "Coach Migs" });
    expect("status" in p.slot).toBe(false);
    expect(p.copy).toMatchObject({ coachStatus: "accepted", answeredBy: "u1", declineReason: null });
  });
  it("decline keeps the booking (and the customer's contact) for staff to follow up", () => {
    const p = answerPatches(false, { uid: "s1", name: "Liza", staff: true }, "Out of town");
    expect(p.slot).toEqual({ coachStatus: "declined", coachAnsweredBy: "staff", coachAnsweredByName: "Liza" });
    expect(p.copy).toMatchObject({ coachStatus: "declined", answeredBy: "staff", declineReason: "Out of town" });
  });
});

describe("charging a coaching booking at the POS", () => {
  const P = { price: 130000, coachFee: 80000 };
  it("uses the menu's price and coach fee, never what the booking says", () => {
    expect(coachingCharge({ price: 100, coachFee: 999999 }, P, { payRate: 70000 }, 1)).toEqual({ unitPrice: 130000, fee: 80000 });
  });
  it("a package from before coach fees keeps the coach's old rates", () => {
    expect(coachingCharge({}, { price: 50000, coachFee: null }, { clientRate: 100000, payRate: 70000 }, 2)).toEqual({ unitPrice: 250000, fee: 140000 });
  });
});
