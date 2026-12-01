import { describe, expect, it } from "vitest";
import type { Account } from "./accounts";
import { mergeAccounts } from "./merge";
import { SIGNUP_FORM0, sameAsCandidates, sameReason, signupErrors, signupFields, toMerge } from "./signup";

const F = { ...SIGNUP_FORM0, name: "  Juan   Dela Cruz ", phone: "0917 123 4567" };

describe("sign-up form", () => {
  it("needs a name and a mobile or email", () => {
    expect(signupErrors(SIGNUP_FORM0)).toMatchObject({ name: "Enter your name.", contact: expect.any(String) });
    expect(signupErrors(F)).toEqual({});
    expect(signupErrors({ ...F, phone: "", email: "juan@gmail.com" })).toEqual({});
  });
  it("checks the mobile and email format", () => {
    expect(signupErrors({ ...F, phone: "0917 123 456" }).phone).toBeTruthy();
    expect(signupErrors({ ...F, email: "juan@gmail" }).email).toBeTruthy();
  });
  it("makes a walk-in account with no credit, and marketing only when ticked", () => {
    const x = signupFields({ ...F, reclub: "@JuanDC", email: " Juan@Gmail.com ", level: "Novice" });
    expect(x).toMatchObject({ name: "Juan Dela Cruz", reclubHandle: "juandc", email: "juan@gmail.com", level: "Novice", pref: "near", signup: true, light: true, balance: 0, creditLimit: 0, marketingOptIn: false, nickname: null, duprId: null });
    expect(signupFields({ ...F, marketing: true }).marketingOptIn).toBe(true);
  });
});

describe("same person", () => {
  const old: Account = { id: "o", name: "Juan Dela Cruz", reclubName: "Juan DC", reclubHandle: "juandc", phone: "+63 917 123 4567" };
  const s: Account = { id: "s", name: "Juan D.", phone: "09171234567", signup: true };
  it("matches by mobile in any format, email, Reclub ID or exact name", () => {
    expect(sameReason(s, old)).toBe("mobile");
    expect(sameReason({ ...s, phone: null, email: "J@x.ph" }, { ...old, email: "j@x.ph" })).toBe("email");
    expect(sameReason({ ...s, phone: null, reclubHandle: "juandc" }, old)).toBe("Reclub ID");
    expect(sameReason({ ...s, phone: null, name: "juan  dc" }, old)).toBe("name");
    expect(sameReason({ ...s, phone: null }, old)).toBeNull();
  });
  it("only when one of them came from the sign-up page, and not after 'not the same'", () => {
    expect(sameAsCandidates(s, [old, s]).map((x) => x.account.id)).toEqual(["o"]);
    expect(sameAsCandidates({ ...s, signup: false }, [old])).toEqual([]);
    expect(sameAsCandidates({ ...s, notSameAs: ["o"] }, [old])).toEqual([]);
    expect(sameAsCandidates(s, [{ ...old, notSameAs: ["s"] }])).toEqual([]);
    expect(sameAsCandidates(old, [s]).map((x) => x.reason)).toEqual(["mobile"]);
  });
  it("lists pairs a cashier marked, keep first", () => {
    expect(toMerge([old, { ...s, sameAs: "o" }]).map(([k, g]) => [k.id, g.id])).toEqual([["o", "s"]]);
    expect(toMerge([{ ...s, sameAs: "gone" }])).toEqual([]);
  });
});

describe("merging a sign-up", () => {
  const keep: Account = { id: "o", name: "Juan", light: false, sameAs: null };
  it("copies marketing consent when the sign-up's choice is newer", () => {
    const m = mergeAccounts(keep, { id: "s", name: "Juan D.", signup: true, light: true, marketingOptIn: true, marketingAt: "2026-12-01T10:00:00Z" }, false);
    expect(m.update).toMatchObject({ marketingOptIn: true, marketingAt: "2026-12-01T10:00:00Z" });
    expect(m.copied).toContain("Marketing consent");
    const older = mergeAccounts({ ...keep, marketingOptIn: false, marketingAt: { seconds: 1_900_000_000 } }, { id: "s", name: "x", marketingOptIn: true, marketingAt: "2026-01-01T00:00:00Z" }, false);
    expect("marketingOptIn" in older.update).toBe(false);
  });
  it("a sign-up kept over a full account becomes full, and its same-as note clears", () => {
    expect(mergeAccounts({ id: "s", name: "x", light: true, sameAs: "o" }, { id: "o", name: "Juan" }, false).update).toMatchObject({ light: false, sameAs: null });
  });
});
