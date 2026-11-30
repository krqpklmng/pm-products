import { describe, expect, it } from "vitest";
import { amortize, bookValue, capitalTotal, depreciationFor, ledgerVoidNeeded, ownersAudit, sharesTotal, splitByShare, startupCost, voidPatch, ymOf, type Asset, type Investor, type Loan } from "./investor";
import { ymAdd } from "./expenses";

const inv = (id: string, share: number, active = true): Investor => ({ id, name: id, share, active });
const asset = (x: Partial<Asset>): Asset => ({ id: "a", name: "A", category: "Courts", cost: 120000, boughtOn: "2026-01-15", lifeMonths: 12, ...x });

describe("months", () => {
  it("ymOf and ymAdd", () => {
    expect(ymOf("2026-11-26")).toBe("2026-11");
    expect(ymAdd("2026-11", 2)).toBe("2027-01");
    expect(ymAdd("2026-01", -1)).toBe("2025-12");
  });
});

describe("splitByShare", () => {
  it("splitByShare 60/40", () => expect(splitByShare(100000, [inv("a", 60), inv("b", 40)])).toEqual([{ investorId: "a", amount: 60000 }, { investorId: "b", amount: 40000 }]));
  it("splitByShare odd centavo", () => {
    const r = splitByShare(100001, [inv("a", 50), inv("b", 50)]);
    expect(r.map((x) => x.amount)).toEqual([50001, 50000]);
    expect(r.reduce((s, x) => s + x.amount, 0)).toBe(100001);
  });
  it("splitByShare skips inactive and normalizes", () => expect(splitByShare(60000, [inv("a", 30), inv("b", 30), inv("c", 40, false)]).map((x) => x.amount)).toEqual([30000, 30000]));
  it("leftover goes to the largest share first", () => expect(splitByShare(100, [inv("a", 10), inv("b", 20), inv("c", 70)]).map((x) => x.amount)).toEqual([10, 20, 70]));
  it("three-way split of 100 centavos never loses one", () => {
    const r = splitByShare(100, [inv("a", 33.33), inv("b", 33.33), inv("c", 33.34)]);
    expect(r.reduce((s, x) => s + x.amount, 0)).toBe(100);
    expect(r.map((x) => x.amount)).toEqual([33, 33, 34]);
  });
  it("no active investors gives no lines", () => expect(splitByShare(500, [inv("a", 50, false)])).toEqual([]));
  it("sharesTotal warns off 100", () => expect(sharesTotal([inv("a", 60), inv("b", 30)])).toBe(90));
});

describe("depreciation", () => {
  it("depreciation starts the month after purchase", () => {
    expect(depreciationFor(asset({}), "2026-01")).toBe(0);
    expect(depreciationFor(asset({}), "2026-02")).toBe(10000);
  });
  it("depreciation ends exactly at cost", () => {
    const a = asset({ cost: 100000, lifeMonths: 3 });
    expect(["2026-02", "2026-03", "2026-04", "2026-05"].map((m) => depreciationFor(a, m))).toEqual([33333, 33333, 33334, 0]);
  });
  it("stops after disposal", () => {
    const a = asset({ disposedOn: "2026-04-10" });
    expect(depreciationFor(a, "2026-04")).toBe(10000);
    expect(depreciationFor(a, "2026-05")).toBe(0);
  });
  it("bookValue is cost less wear to date, never below 0", () => {
    expect(bookValue(asset({}), "2026-01")).toBe(120000);
    expect(bookValue(asset({}), "2026-04")).toBe(90000);
    expect(bookValue(asset({}), "2030-01")).toBe(0);
  });
  it("startupCost counts assets bought on or before openedOn", () => {
    const L = [asset({ cost: 100, boughtOn: "2025-12-01" }), asset({ cost: 200, boughtOn: "2026-01-10" }), asset({ cost: 400, boughtOn: "2026-01-11" })];
    expect(startupCost(L, "2026-01-10")).toBe(300);
    expect(startupCost(L, null)).toBe(0);
  });
});

describe("loans", () => {
  const loan = (x: Partial<Loan>): Loan => ({ id: "l", lender: "Bank", principal: 100000000, ratePct: 12, startOn: "2026-01-05", termMonths: 12, ...x });
  it("amortize matches a known schedule", () => {
    const s = amortize(loan({}));
    expect(s[0]).toEqual({ ym: "2026-02", payment: 8884879, interest: 1000000, principal: 7884879, balance: 100000000 - 7884879 });
    expect(s).toHaveLength(12);
    expect(s.at(-1)!.balance).toBe(0);
    expect(s.reduce((t, m) => t + m.principal, 0)).toBe(100000000);
  });
  it("zero-rate loan", () => {
    const s = amortize(loan({ principal: 120000, ratePct: 0 }));
    expect(s[0]!.payment).toBe(10000);
    expect(s[0]!.interest).toBe(0);
    expect(s.at(-1)!.balance).toBe(0);
  });
  it("prepayment shortens the term", () => {
    const s = amortize(loan({ prepay: [{ date: "2026-04-20", amount: 50000000 }] }));
    expect(s.length).toBeLessThan(12);
    expect(s.at(-1)!.balance).toBe(0);
    expect(s.every((m) => m.balance >= 0)).toBe(true);
  });
});

describe("capital", () => {
  it("capitalTotal skips void", () => expect(capitalTotal([{ amount: 5000 }, { amount: 3000, status: "void" }])).toBe(5000));
});

describe("voidPatch", () => {
  it("voidPatch refuses an already void record", () => expect(() => voidPatch({ status: "void" }, "Typo")).toThrow("Already voided."));
  it("voidPatch needs a reason", () => expect(() => voidPatch({ status: "active" }, "  ")).toThrow("Enter a reason."));
  it("voidPatch trims the reason", () => expect(voidPatch({ status: "active" }, "Typo ")).toEqual({ status: "void", voidReason: "Typo" }));
});
describe("voiding a payout", () => {
  it("ledgerVoidNeeded voids only an active entry while Ledger is active", () => {
    expect(ledgerVoidNeeded({ status: "active" }, "active")).toBe(true);
    expect(ledgerVoidNeeded({ status: "void" }, "active")).toBe(false);
    expect(ledgerVoidNeeded(null, "active")).toBe(false);
    expect(ledgerVoidNeeded({ status: "active" }, "readonly")).toBe(false);
    expect(ledgerVoidNeeded({ status: "active" }, "absent")).toBe(false);
  });
});

describe("audit log", () => {
  it("ownersAudit never names an investor, a share or a note", () => {
    const lines = [ownersAudit("investor", "edited", { name: "Maria Santos", share: 52.5 }), ownersAudit("capital", "added", { name: "Maria Santos", amount: 1000000, date: "2026-10-01" }), ownersAudit("payout", "voided", { amount: 500000, date: "2026-10-01" })];
    for (const l of lines) { expect(l).not.toMatch(/Maria|52\.5/); }
    expect(lines[0]).toBe("investor edited");
    expect(lines[1]).toBe("capital added: ₱10,000.00 on 2026-10-01");
    expect(lines[2]).toBe("investor payout voided: ₱5,000.00 from 2026-10-01");
  });
});