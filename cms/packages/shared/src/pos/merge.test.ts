import { describe, expect, it } from "vitest";
import type { Account } from "./accounts";
import { mergeAccounts } from "./merge";

const A: Account = { id: "a", name: "Juan", phone: "0917", balance: 10000, credit: 5000, creditLimit: 200000 };
const B: Account = { id: "b", name: "Juan D", phone: "0999", email: "j@x.ph", level: "Novice", pref: "any", balance: 2500, credit: 15000, creditLimit: 300000, reclubHandle: "juand" };

describe("merging accounts", () => {
  it("adds balance and credit, fills only what is missing", () => {
    const m = mergeAccounts(A, B, true);
    expect(m.update).toEqual({ email: "j@x.ph", reclubHandle: "juand", level: "Novice", pref: "any", creditLimit: 300000, balance: 12500, credit: 20000 });
    expect(m.copied).toEqual(["Reclub ID", "Email", "Level"]);
    expect(m.membership).toBe(null);
  });
  it("keeps the credit limit when it isn't higher, or when only an owner may change it", () => {
    expect("creditLimit" in mergeAccounts(A, B, false).update).toBe(false);
    expect("creditLimit" in mergeAccounts(A, { ...B, creditLimit: 100 }, true).update).toBe(false);
  });
  it("never writes undefined", () => {
    const m = mergeAccounts({ id: "a", name: "x" }, { id: "b", name: "y", memberId: "PM-1" }, true);
    expect(Object.values(m.update).includes(undefined as never)).toBe(false);
    expect(m.update).toMatchObject({ balance: 0, credit: 0, isMember: true, memberId: "PM-1", memberNo: null, expiresOn: null });
    expect(m.membership).toBe("copied");
  });
  it("two members: keeps the first Member ID and the later end date", () => {
    const a = { ...A, memberId: "PM-1", isMember: true, expiresOn: "2026-12-01", planId: "p1", planName: "Monthly" }, b = { ...B, memberId: "PM-2", isMember: true, expiresOn: "2027-03-01", planId: "p2", planName: "Yearly" };
    const m = mergeAccounts(a, b, true);
    expect(m.update).toMatchObject({ expiresOn: "2027-03-01", planId: "p2", planName: "Yearly" });
    expect("memberId" in m.update).toBe(false);
    expect(m.membership).toBe("extended");
    expect(mergeAccounts(b, a, true).membership).toBe(null);
  });
  it("keeps V1 dues records", () => {
    const b = { ...B, isMember: true, monthlyDues: 50000, memberSince: "2025-01-01", paidThrough: "2026-12" } as Account;
    expect(mergeAccounts(A, b, true).update).toMatchObject({ isMember: true, monthlyDues: 50000, memberSince: "2025-01-01", paidThrough: "2026-12" });
    expect(mergeAccounts({ ...A, isMember: true, paidThrough: "2026-10" } as Account, b, true).update).toMatchObject({ paidThrough: "2026-12" });
  });
  it("adds up loyalty stamps already used", () => {
    expect(mergeAccounts({ ...A, loyaltyUsed: 10 }, { ...B, loyaltyUsed: 20 }, true).update.loyaltyUsed).toBe(30);
    expect(mergeAccounts(A, { ...B, loyaltyUsed: 10 }, true).update.loyaltyUsed).toBe(10);
  });
  it("won't merge an account into itself", () => expect(() => mergeAccounts(A, A, true)).toThrow(/different/));
});
