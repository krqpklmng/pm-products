import { creditSpent, creditSplit, tendered } from "./credit";

interface SplitOrder { status: string; total: number; balanceDue?: number; openPlay?: unknown; payment?: { method?: string; creditUsed?: number } | null }
export interface SalesSplit { count: number; sales: number; cash: number; gcash: number; card: number; credit: number; settleLater: number; unpaid: number; paidLater: number; other: number }

/** What is still owed on an order. */
export const orderDue = (o: SplitOrder) => (o.status === "charged" ? o.balanceDue ?? o.total : 0);
/** Where each order's money is. The parts always add up to `sales`. Money received later for a charged order is `paidLater`, so cash and GCash match the shift's sales. */
export function salesSplit(orders: SplitOrder[]): SalesSplit {
  const s: SalesSplit = { count: 0, sales: 0, cash: 0, gcash: 0, card: 0, credit: 0, settleLater: 0, unpaid: 0, paidLater: 0, other: 0 };
  for (const o of orders) {
    if (o.status === "void") continue;
    const m = o.payment?.method;
    s.count++; s.sales += o.total;
    if (m === "charge" || o.status === "charged") {
      const due = orderDue(o);
      s[o.openPlay ? "settleLater" : "unpaid"] += due; s.paidLater += o.total - due;
      continue;
    }
    s.credit += creditSpent(o);
    s[m === "cash" ? "cash" : m === "gcash_maya" ? "gcash" : m === "card" ? "card" : "other"] += tendered(o);
  }
  return s;
}

/** How a payment on an unpaid order is made up. Amounts are centavos. */
export function payPlan(i: { due: number; amount: number; credit: number; useCredit: boolean }) {
  const error = !(i.amount > 0) ? "Enter the amount received." : i.amount > i.due ? "The amount can't be more than what is left to pay." : null;
  const { used, rest } = creditSplit(i.useCredit ? i.credit : 0, error ? 0 : i.amount);
  return { amount: i.amount, used, rest, left: error ? i.due : i.due - i.amount, error };
}
