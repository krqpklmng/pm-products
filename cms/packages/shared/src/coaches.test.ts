import { describe, expect, it } from "vitest";
import { coachSessions, lineCoachFee, mondayOf } from "./coaches";

const coach = { id: "m", name: "Coach Migs", clientRate: 100000, payRate: 70000, hours: 2 };
describe("coach sessions and fees", () => {
  it("week starts Monday", () => { expect(mondayOf("2026-11-23")).toBe("2026-11-23"); expect(mondayOf("2026-11-29")).toBe("2026-11-23"); expect(mondayOf("2026-11-30")).toBe("2026-11-30"); });
  it("fee = pay rate × hours × qty; booking date wins", () => {
    const o = { id: "o1", orderNo: "x-0001", dateKey: "20261208", status: "paid", customerName: "Tan", subtotal: 240000, total: 240000,
      items: [{ lineId: "l1", name: "Group clinic", qty: 1, unitPrice: 240000, lineTotal: 240000, coach, booking: { date: "2026-12-09", hour: 16, hours: 2 } },
        { lineId: "l2", name: "Water", qty: 1, unitPrice: 2500 }] };
    const L = coachSessions([o]);
    expect(L).toHaveLength(1);
    expect(L[0]).toMatchObject({ key: "o1:l1", coachId: "m", coachName: "Coach Migs", date: "2026-12-09", hour: 16, hours: 2, fee: 140000, client: "Tan", clientUnpaid: false, flag: "" });
  });
  it("flags a client who paid less than the list price", () => {
    const o = { id: "o2", orderNo: "x-0002", dateKey: "20261209", status: "charged", customerName: "Juan", subtotal: 240000, total: 216000, discount: { reason: "Promo" },
      items: [{ lineId: "l1", name: "Group clinic", qty: 1, unitPrice: 240000, lineTotal: 240000, coach, booking: { date: "2026-12-09", hour: 16, hours: 2 } }] };
    const [s] = coachSessions([o]);
    expect(s).toMatchObject({ fee: 140000, clientUnpaid: true });
    expect(s!.flag).toMatch(/Client paid ₱2,160\.00 instead of ₱2,400\.00 \(Promo\)/);
  });
  it("void orders and lines without a coach give no session", () => {
    const o = { id: "o3", dateKey: "20261209", status: "void", items: [{ lineId: "l1", name: "Clinic", qty: 1, unitPrice: 1, coach }] };
    expect(coachSessions([o, { id: "o4", dateKey: "20261209", status: "paid", items: [{ lineId: "l1", name: "Court Rental", qty: 1, unitPrice: 40000 }] }])).toEqual([]);
  });
  it("package coach fee × qty; the order line's group is kept", () => {
    const o = { id: "o5", orderNo: "x-0005", dateKey: "20261202", status: "paid", customerName: "Ton", subtotal: 260000, total: 260000,
      items: [{ lineId: "l1", name: "Duo Coaching", qty: 2, unitPrice: 130000, lineTotal: 260000, coach: { id: "m", name: "Coach Lark", hours: 1, fee: 80000 }, booking: { id: "g1", date: "2026-12-02", hour: 9, hours: 1 } }] };
    expect(coachSessions([o])[0]).toMatchObject({ fee: 160000, hours: 1, qty: 2, group: "g1" });
  });
  it("line coach fee: package fee, else legacy pay rate × hours", () => {
    expect(lineCoachFee({ id: "m", name: "M", hours: 1, fee: 80000 })).toBe(80000);
    expect(lineCoachFee({ id: "m", name: "M", hours: 1, fee: 0, payRate: 50000 })).toBe(0);
    expect(lineCoachFee({ id: "m", name: "M", hours: 2, payRate: 35000 })).toBe(70000);
    expect(lineCoachFee({ id: "m", name: "M", hours: 2 })).toBe(0);
  });
});
