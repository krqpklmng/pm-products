import { describe, expect, it } from "vitest";
import { shiftTotals } from "./pos/shift";
import { buildLedger, ledgerSums, type LedgerAccount, type LedgerEntry, type LedgerInput, type LShift } from "./ledger";

const T = (s: string) => Date.parse(`${s}:00+08:00`);
const accounts: LedgerAccount[] = [{ id: "drawer", name: "Drawer", type: "drawer" }, { id: "gcash", name: "GCash", type: "gcash" }, { id: "bank", name: "Bank", type: "bank" }, { id: "pc", name: "Petty", type: "petty" }];
const openings = { start: "2026-11-24", balances: { drawer: { amount: 2000, date: "2026-11-24" }, gcash: { amount: 500, date: "2026-11-24" }, bank: { amount: 10000, date: "2026-11-24" } } };
const base: LedgerInput = { openings, accounts, shifts: [], payments: [], restocks: [], voids: [], entries: [], now: T("2026-11-25T20:00") };
const shift = (x: Partial<LShift> = {}): LShift => ({ id: "s1", openedAt: T("2026-11-24T08:00"), closedAt: T("2026-11-24T22:00"), openingCash: 2000, countedCash: 5000, totals: { cashSales: 3000, gcashMayaSales: 700 }, ...x });
const entry = (x: Partial<LedgerEntry>): LedgerEntry => ({ id: "e1", kind: "transfer", label: "Deposit", from: "drawer", to: "bank", amount: 1000, fee: 0, ref: null, note: null, date: "2026-11-24", dateKey: "20261124", status: "active", drawer: true, shiftId: null, by: "u", byName: "Ana", createdAt: T("2026-11-24T23:00"), ...x });
const run = (x: Partial<LedgerInput>) => buildLedger({ ...base, ...x });

describe("ledger", () => {
  it("starts from opening balances and adds a closed shift", () => {
    const r = run({ shifts: [shift()] });
    expect(r.balances).toMatchObject({ drawer: 5000, gcash: 1200, bank: 10000 });
    expect(r.rows.some((x) => x.kind === "count")).toBe(false);
  });
  it("the drawer always equals the count at close, with the difference shown", () => {
    const r = run({ shifts: [shift({ countedCash: 4950, varianceNote: "coins" })] });
    expect(r.balances.drawer).toBe(4950);
    expect(r.rows.find((x) => x.kind === "count")).toMatchObject({ label: "Cash short at shift close", from: "drawer", amount: 50, note: "coins" });
  });
  it("shows an opening cash difference", () => {
    const r = run({ shifts: [shift(), shift({ id: "s2", openedAt: T("2026-11-25T08:00"), closedAt: T("2026-11-25T18:00"), openingCash: 4800, countedCash: 4800, totals: {}, openingNote: "change" })] });
    expect(r.rows.find((x) => x.id === "s2_o")).toMatchObject({ from: "drawer", amount: 200, note: "change" });
    expect(r.balances.drawer).toBe(4800);
  });
  it("moving money keeps the total, except the fee", () => {
    const before = run({ shifts: [shift()] }).total;
    expect(run({ shifts: [shift()], entries: [entry({})] })).toMatchObject({ total: before, balances: { drawer: 4000, bank: 11000 } });
    expect(run({ shifts: [shift()], entries: [entry({ fee: 15 })] }).total).toBe(before - 15);
  });
  it("in transit: out of the drawer, not yet in the bank, still in the total", () => {
    const r = run({ shifts: [shift()], entries: [entry({ status: "transit" })] });
    expect(r.balances).toMatchObject({ drawer: 4000, bank: 10000 });
    expect(r.total).toBe(run({ shifts: [shift()] }).total);
    expect(run({ shifts: [shift()], entries: [entry({ status: "void" })] }).balances).toMatchObject({ drawer: 5000, bank: 10000 });
  });
  it("a deposit during a shift isn't counted as short at close", () => {
    const r = run({ shifts: [shift({ countedCash: 4000 })], entries: [entry({ createdAt: T("2026-11-24T15:00"), shiftId: "s1" })] });
    expect(r.balances.drawer).toBe(4000);
    expect(r.rows.some((x) => x.kind === "count")).toBe(false);
  });
  it("expenses, reimbursements and restocks leave the account they were paid from", () => {
    const p = { amount: 100, date: "2026-11-25", status: "active", createdAt: T("2026-11-25T10:00") };
    const r = run({ payments: [{ ...p, id: "1", source: "bank" }, { ...p, id: "2", source: "owner" }, { ...p, id: "3", source: "owner", accountId: "pc", reimburseTo: "Ana" }, { ...p, id: "4", source: "gcash", status: "reversed" }],
      restocks: [{ id: "r", status: "active", total: 250, payment: { status: "paid", source: "gcash", amount: 250, paidAt: T("2026-11-25T11:00") } }, { id: "u", status: "active", total: 9, payment: { status: "unpaid" } }] });
    expect(r.balances).toMatchObject({ bank: 9900, pc: -100, gcash: 250 });
    expect(r.rows.map((x) => x.kind)).toContain("reimb");
    expect(r.rows.some((x) => x.id === "pay_2")).toBe(false);
    expect(r.rows.find((x) => x.id === "pay_4")!.status).toBe("void");
  });
  it("a late void is a refund, and a void inside its shift is not", () => {
    const v = { id: "o", shiftId: "s1", total: 300, payment: { method: "gcash_maya" } };
    expect(run({ shifts: [shift()], voids: [{ ...v, voidedAt: T("2026-11-25T09:00") }] }).balances.gcash).toBe(900);
    expect(run({ shifts: [shift()], voids: [{ ...v, voidedAt: T("2026-11-24T12:00") }] }).balances.gcash).toBe(1200);
  });
  it("ignores activity before the start date, and includes the open shift so far", () => {
    expect(run({ shifts: [shift({ openedAt: T("2026-11-23T08:00"), closedAt: T("2026-11-23T22:00") })] }).balances.drawer).toBe(2000);
    expect(run({ openShift: shift({ id: "s9", openedAt: T("2026-11-25T08:00"), closedAt: null, countedCash: null, totals: { cashSales: 800, gcashMayaSales: 50 } }) }).balances).toMatchObject({ drawer: 2800, gcash: 550 });
  });
  it("money in and out leave out moves and starting balances", () => {
    const { rows } = run({ shifts: [shift()], entries: [entry({ fee: 10 })] });
    expect(ledgerSums(rows, null)).toEqual({ inn: 3700, out: 10 });
    expect(ledgerSums(rows, "drawer")).toEqual({ inn: 3000, out: 1010 });
  });
});

it("a shift's expected cash goes down by deposits and up by cash moved in", () => {
  const o = [{ status: "paid", total: 3000, payment: { method: "cash" } }];
  expect(shiftTotals(2000, o).expected).toBe(5000);
  expect(shiftTotals(2000, o, { cashMovedOut: 1500, cashMovedIn: 200 })).toMatchObject({ expected: 3700, totals: { cashMovedOut: 1500, cashMovedIn: 200 } });
});

describe("ledger, card", () => {
  const acc = [...accounts, { id: "bdo", name: "BDO", type: "bank" as const }];
  it("card sales at shift close go to the card account", () => {
    const r = run({ accounts: acc, cardAccount: "bdo", shifts: [shift({ totals: { cashSales: 3000, cardSales: 50000, cardSettlements: 1000, cardReversals: 500 } })] });
    expect(r.rows.find((x) => x.id === "s1_k")).toMatchObject({ to: "bdo", amount: 50500, label: "Shift close, card" });
  });
  it("card sales never go into a cash account (drawer or petty cash)", () => {
    const A = [...acc, { id: "dr2", name: "Drawer 2", type: "drawer" as const }, { id: "pc2", name: "Petty", type: "petty" as const }];
    for (const ka of ["dr2", "pc2"]) expect(run({ accounts: A, cardAccount: ka, shifts: [shift({ totals: { cardSales: 50000 } })] }).rows.some((x) => x.id === "s1_k")).toBe(false);
  });
  it("no card row without a card account", () => {
    const r = run({ accounts: acc, shifts: [shift({ totals: { cardSales: 50000 } })] });
    expect(r.rows.some((x) => x.id === "s1_k")).toBe(false);
  });
  it("a card order voided after its shift is refunded from the card account", () => {
    const r = run({ accounts: acc, cardAccount: "bdo", shifts: [shift()], voids: [{ id: "o1", orderNo: "X-7", shiftId: "s1", total: 5000, payment: { method: "card" }, voidedAt: T("2026-11-25T09:00") }] });
    expect(r.rows.find((x) => x.id === "void_o1")).toMatchObject({ from: "bdo", amount: 5000 });
  });
});
