import { creditSpent, tendered } from "./credit";

/** Shift summary, same math as V1 live(). Settlements/dues/reversals come from Phase 3; pass them when available. */
type Money = { method: string; amount: number };
interface ShiftOrder { status: string; total: number; discountAmount?: number; payment?: { method?: string; creditUsed?: number } }

export interface ShiftTotals {
  ordersCount: number; cashSales: number; gcashMayaSales: number; chargedSales: number;
  cashSettlements: number; gcashMayaSettlements: number; cashReversals: number; gcashMayaReversals: number;
  cashDues: number; gcashMayaDues: number; discountsTotal: number; voidsCount: number; cashPayouts: number;
  /** Paid from account credit: no money came in. Absent when there was none. */
  creditSales?: number;
  /** Card: not cash, so not in the drawer. Absent when there was none. */
  cardSales?: number; cardSettlements?: number; cardReversals?: number;
  /** Cash moved by the Ledger (deposits out, change added in). Absent on shifts closed before it. */
  cashMovedOut?: number; cashMovedIn?: number;
}

export function shiftTotals(openingCash: number, orders: ShiftOrder[], extra: { settlements?: Money[]; reversals?: Money[]; dues?: Money[]; cashPayouts?: number; cashMovedOut?: number; cashMovedIn?: number } = {}) {
  const ok = orders.filter((o) => o.status !== "void");
  const sum = <T>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);
  const by = (m: string) => sum(ok.filter((o) => o.payment?.method === m), tendered), credit = sum(ok, creditSpent);
  const of = (a: Money[] | undefined, m: string) => sum((a ?? []).filter((x) => x.method === m), (x) => x.amount);
  const totals: ShiftTotals = {
    ordersCount: ok.length, cashSales: by("cash"), gcashMayaSales: by("gcash_maya"), chargedSales: by("charge"),
    cashSettlements: of(extra.settlements, "cash"), gcashMayaSettlements: of(extra.settlements, "gcash_maya"),
    cashReversals: of(extra.reversals, "cash"), gcashMayaReversals: of(extra.reversals, "gcash_maya"),
    cashDues: of(extra.dues, "cash"), gcashMayaDues: of(extra.dues, "gcash_maya"),
    discountsTotal: sum(ok, (o) => o.discountAmount ?? 0), voidsCount: orders.length - ok.length, cashPayouts: extra.cashPayouts ?? 0,
    ...(credit ? { creditSales: credit } : {}),
    ...Object.fromEntries(([["cardSales", by("card")], ["cardSettlements", of(extra.settlements, "card")], ["cardReversals", of(extra.reversals, "card")]] as const).filter(([, v]) => v)),
    ...(extra.cashMovedOut ? { cashMovedOut: extra.cashMovedOut } : {}), ...(extra.cashMovedIn ? { cashMovedIn: extra.cashMovedIn } : {}),
  };
  const expected = openingCash + totals.cashSales + totals.cashSettlements + totals.cashDues - totals.cashReversals - totals.cashPayouts - (extra.cashMovedOut ?? 0) + (extra.cashMovedIn ?? 0);
  return { totals, expected };
}
