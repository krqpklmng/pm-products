import { describe, expect, it } from "vitest";
import { cleanTitle, findAccountFor, makeVoucherCodes, opKey, opPrice, pickSession, sessionTier, voucherStatus, voucherWarning } from "./openplay";

const S = [
  { code: "M1", day: "20261123", hour: 7, start: "2026-11-23T07:00:00+08:00", title: "Morning 🌞 Open Play" },
  { code: "E1", day: "20261123", hour: 16, start: "2026-11-23T16:00:00+08:00", title: "Evening 1" },
  { code: "E2", day: "20261123", hour: 18, start: "2026-11-23T18:00:00+08:00", title: "Evening 2" },
];
describe("Open Play helpers (V1-compatible)", () => {
  it("slot key: date, session, handle or name", () => {
    expect(opKey("20261123", "E1", { handle: "JuanDC", name: "Juan" })).toBe("20261123_E1_juandc");
    expect(opKey("20261123", "E1", { name: "Ana Lim +1" })).toBe("20261123_E1_analim1");
  });
  it("tier names: morning, evening 1, evening 2", () => {
    expect(sessionTier(S, "M1")).toBe("morning");
    expect(sessionTier(S, "E2")).toBe("evening 2");
    expect(cleanTitle(S[0]!.title)).toBe("Morning Open Play");
  });
  it("picks today's session that hasn't ended (start + 4h)", () => {
    expect(pickSession(S, "20261123", Date.parse("2026-11-23T17:30:00+08:00"))).toBe("E1");
    expect(pickSession(S, "20261123", Date.parse("2026-11-23T23:30:00+08:00"))).toBe("M1");
  });
  it("finds the linked account by id, Reclub handle, then Reclub name", () => {
    const cs = [{ id: "a", name: "Juan", reclubHandle: "juandc" }, { id: "b", name: "Mia", reclubName: "Mia S" }];
    expect(findAccountFor(cs, { name: "x", handle: "JUANDC" })?.id).toBe("a");
    expect(findAccountFor(cs, { name: "mia s" })?.id).toBe("b");
    expect(findAccountFor(cs, { name: "x", acct: "b" })?.id).toBe("b");
    expect(findAccountFor(cs, { name: "nobody" })).toBeNull();
  });
  it("price: Reclub fee wins; member rule maps fee to member price; else menu price + session option", () => {
    const member = { memberId: "PM-1", expiresOn: "2026-12-31" };
    const set = { memberGraceDays: 3, memberExpiringDays: 7 };
    expect(opPrice({ fee: 15000, menuPrice: 12000, optionDelta: 3000, account: null, rules: [], settings: set, today: "2026-11-23", memberOn: true })).toEqual({ price: 15000, srp: null, source: "reclub" });
    expect(opPrice({ fee: 15000, menuPrice: 12000, optionDelta: 0, account: member, rules: [{ from: 15000, to: 13000 }], settings: set, today: "2026-11-23", memberOn: true })).toEqual({ price: 13000, srp: 15000, source: "member" });
    expect(opPrice({ fee: null, menuPrice: 12000, optionDelta: 3000, account: member, rules: [{ from: 15000, to: 13000 }], settings: set, today: "2026-11-23", memberOn: true })).toEqual({ price: 15000, srp: null, source: "menu" });
  });
});

describe("vouchers", () => {
  it("status and warnings", () => {
    expect(voucherStatus({ status: "unused", uses: 0, maxUses: 1 }, "2026-11-23")).toBe("unused");
    expect(voucherStatus({ status: "unused", uses: 1, maxUses: 1 }, "2026-11-23")).toBe("used");
    expect(voucherStatus({ status: "unused", uses: 0, maxUses: 1, expires: "2026-11-01" }, "2026-11-23")).toBe("expired");
    expect(voucherStatus({ status: "void" }, "2026-11-23")).toBe("void");
    expect(voucherWarning(null, 0, "2026-11-23")).toMatch(/isn't in the voucher list/);
    expect(voucherWarning(null, 2, "2026-11-23")).toMatch(/already used 2/);
    expect(voucherWarning({ status: "unused", uses: 0, maxUses: 1 }, 0, "2026-11-23")).toBeNull();
  });
  it("codes: prefix, unique, no look-alike letters", () => {
    let i = 0;
    const rand = (n: number) => Array.from({ length: n }, () => i++ % 256);
    const codes = makeVoucherCodes("pm!", 5, new Set(["PM-ABCDE"]), rand);
    expect(codes).toHaveLength(5);
    expect(new Set(codes).size).toBe(5);
    for (const c of codes) expect(c).toMatch(/^PM-[A-HJ-NP-Z2-9]{5}$/);
  });
});
