/** Loyalty Points: paid Open Plays earn stamps; a full card gives one free Open Play voucher. */
import { isoPlus } from "../dates";
import type { Account } from "./accounts";

export interface LoyaltySettings { loyaltyEnabled?: boolean; loyaltyEvery?: number; loyaltyVoucherDays?: number }
export const LOYALTY_MAX = 50;
export const LOYALTY_MAX_DAYS = 730;

/** Open Plays per free voucher. */
export const loyaltyEvery = (s: LoyaltySettings) => Math.min(LOYALTY_MAX, Math.max(1, Math.round(s.loyaltyEvery ?? 10)));
/** Days until a loyalty voucher expires; 0 = never. */
export const loyaltyDays = (s: LoyaltySettings) => Math.min(LOYALTY_MAX_DAYS, Math.max(0, Math.round(s.loyaltyVoucherDays ?? 30)));

/** Whether an Open Play sale can earn a stamp. Settle later is marked too and counts once its order is paid. */
export const loyaltyMarks = (method: string, total: number) => method !== "voucher" && total > 0;

interface StampOrder { loyalty?: boolean; status: string; slotCancelled?: unknown }
export const loyaltyCount = (orders: StampOrder[]) => orders.filter((o) => o.loyalty && o.status === "paid" && !o.slotCancelled).length;
export const loyaltyStamps = (orders: StampOrder[], used: number | undefined) => Math.max(0, loyaltyCount(orders) - (used ?? 0));

export function newLoyaltyVoucher(code: string, c: Pick<Account, "id" | "name">, s: LoyaltySettings, today: string) {
  const days = loyaltyDays(s);
  return { code, label: `Loyalty, ${c.name}`, maxUses: 1, uses: 0, status: "unused" as const, expires: days ? isoPlus(today, days) : null, customerId: c.id, source: "loyalty" as const };
}
