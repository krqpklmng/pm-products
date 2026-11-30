import { describe, expect, it } from "vitest";
import { SCHEDULE0 } from "./bookings";
import { contactError, gcashRefOk, onlineBookingDocs, onlineSlots } from "./onlineBooking";

const contact = { name: " Ana Cruz ", phone: "0917 123 4567" };

describe("onlineBookingDocs", () => {
  it("writes one booking and one busy doc per court-hour, grouped per run", () => {
    const d = onlineBookingDocs({ date: "2026-12-01", runs: [{ court: 1, hour: 9, hours: 2 }, { court: 2, hour: 9, hours: 1 }], price: 50000, contact, gcashRef: null });
    expect(d.map((x) => x.id)).toEqual(["2026-12-01_09_c1", "2026-12-01_10_c1", "2026-12-01_09_c2"]);
    expect(d[0]!.booking.group).toBe(d[1]!.booking.group);
    expect(d[0]!.booking.group).not.toBe(d[2]!.booking.group);
    expect(d[1]!.busy).toEqual({ date: "2026-12-01", hour: 10, court: 1 });
    expect(d[0]!.booking).toMatchObject({ status: "pending", source: "online", customerName: "Ana Cruz", email: "", note: null, payPref: "venue", payRef: null, payTotal: null, start: 9, hours: 2 });
  });
  it("puts the whole request's total on a GCash booking", () => {
    const d = onlineBookingDocs({ date: "2026-12-01", runs: [{ court: 1, hour: 9, hours: 2 }], price: 50000, contact, gcashRef: "12 34-567a" });
    expect(d[0]!.booking).toMatchObject({ payPref: "gcash", payRef: "1234567A", payTotal: 100000 });
  });
});

describe("validation", () => {
  it("matches what the security rules accept", () => {
    expect(contactError(contact)).toBe("");
    expect(contactError({ ...contact, name: "A" })).not.toBe("");
    expect(contactError({ ...contact, name: "A".repeat(100) })).not.toBe("");
    expect(contactError({ ...contact, phone: "abc" })).not.toBe("");
    expect(contactError({ ...contact, email: "x" })).not.toBe("");
    expect(gcashRefOk("123-45")).toBe(false);
    expect(gcashRefOk("123-456")).toBe(true);
  });
});

describe("onlineSlots", () => {
  it("marks past, taken, event and free", () => {
    const sch = { ...SCHEDULE0, open: 8, close: 12, once: [{ date: "2026-12-01", from: 11, to: 12, label: "Open Play", courts: [] }] };
    const s = onlineSlots({ sch, taken: new Set(["2026-12-01_09_c1"]), date: "2026-12-01", courts: 1, today: "2026-12-01", hourNow: 8 });
    expect(s.map((x) => x.state)).toEqual(["past", "taken", "free", "event"]);
    expect(s[3]!.reason).toBe("Open Play");
  });
});
