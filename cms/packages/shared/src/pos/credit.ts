/** Account credit (money kept from a cancelled slot) as payment: alone, or first with cash or GCash for the rest. */
interface Paid { total: number; payment?: { method?: string; creditUsed?: number } | null }

export function creditSplit(credit: number, due: number): { used: number; rest: number } {
  const used = Math.min(Math.max(0, credit), due);
  return { used, rest: due - used };
}
/** Part of an order paid from account credit. Full-credit orders from before splitting have no creditUsed. */
export const creditSpent = (o: Paid) => (o.payment?.method === "credit" ? o.total : o.payment?.creditUsed ?? 0);
/** What the order's own method (cash, GCash, charge) covered. Cash counts and totals by method use this, never `total`. */
export const tendered = (o: Paid) => o.total - creditSpent(o);
