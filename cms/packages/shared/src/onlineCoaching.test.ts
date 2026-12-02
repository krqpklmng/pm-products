import { describe, expect, it } from "vitest";
import { onlineCoachingDocs } from "./onlineCoaching";
import { coachKey, slotIds } from "./bookings";

const COPY_KEYS = ["coachId", "date", "hour", "hours", "court", "slots", "product", "clientName", "note", "coachStatus", "answeredBy", "answeredByName", "answeredAt", "declineReason", "fee"];
const req = (auto: boolean) => ({ date: "2026-12-09", hour: 7, hours: 2, court: 2, coachId: "m", coachName: "Coach Migs", product: "Private lesson", productId: "pc", price: 230000, coachFee: 130000, contact: { name: " Paolo Cruz ", phone: "0917 123 4567", email: "p@x.co", note: "First time" }, gcashRef: null, auto });

describe("online coaching request", () => {
  it("auto-accept hours confirm for the coach", () => {
    const r = onlineCoachingDocs(req(true));
    expect(r.slots.map((s) => s.booking.coachStatus)).toEqual(["accepted", "accepted"]);
    expect(r.slots[0]!.booking).toMatchObject({ kind: "coaching", status: "pending", source: "online", coachId: "m", coachName: "Coach Migs", coachAnsweredBy: "auto", productId: "pc", packageId: "pc" });
    expect(r.coachCopy.coachStatus).toBe("accepted");
  });
  it("otherwise the coach confirms", () => {
    const r = onlineCoachingDocs(req(false));
    expect(r.slots.map((s) => s.booking.coachStatus)).toEqual(["pending", "pending"]);
    expect(r.slots[0]!.booking.coachAnsweredBy).toBeNull();
  });
  it("slot, court busy and coach busy ids", () => {
    const r = onlineCoachingDocs(req(false));
    expect(r.slots.map((s) => s.id)).toEqual(slotIds("2026-12-09", 7, 2, 2));
    expect(r.coachBusy.map((b) => b.id)).toEqual([coachKey("2026-12-09", 7, "m"), coachKey("2026-12-09", 8, "m")]);
    expect(r.coachBusy[0]!.data).toEqual({ date: "2026-12-09", hour: 7, coachId: "m" });
    expect(r.slots.every((s) => s.booking.group === r.group)).toBe(true);
    expect(r.slots.every((s) => s.booking.coachFee === 130000 && s.booking.price === 230000)).toBe(true);
  });
  it("the coach copy has exactly the rules' keys and the package coach fee, no price or contact details", () => {
    const c = onlineCoachingDocs(req(false)).coachCopy;
    expect(Object.keys(c).sort()).toEqual([...COPY_KEYS].sort());
    expect(c).toMatchObject({ fee: 130000, clientName: "Paolo Cruz", slots: slotIds("2026-12-09", 7, 2, 2), hours: 2, note: "First time" });
  });
});
