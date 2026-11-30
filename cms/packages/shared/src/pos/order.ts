import { discountAmount, lineTotal, subtotal, total, type Discount } from "../money";
import type { CartLine } from "./cart";

export type PayMethod = "cash" | "gcash_maya" | "card" | "charge" | "credit" | "voucher";
export interface CreditOverride { by: string; cashier: string; reason: string; at: string; overLimitBy: number; limitAtTime: number; balanceBefore: number }
export type OrderDiscount = Discount & { reason: string };

export const orderNumber = (dateKey: string, deviceCode: string, n: number) => `${dateKey}-${deviceCode}-${String(n).padStart(4, "0")}`;

export interface OrderInput {
  items: CartLine[]; discount: OrderDiscount | null; method: PayMethod; received: number; referenceNo: string | null;
  cashierId: string; cashierName: string | null; shiftId: string; orderNo: string; dateKey: string; customerName: string | null;
  customerId?: string | null; creditOverride?: CreditOverride | null; memberId?: string | null;
  /** Paid from the account's credit; `method` covers the rest. */
  creditUsed?: number;
}
export type OrderItem = Omit<CartLine, "track"> & { lineTotal: number };
export interface OrderDoc {
  memberId: string | null; orderNo: string; status: "paid" | "void" | "charged"; customerId: string | null; customerName: string | null; creditOverride: CreditOverride | null;
  items: OrderItem[]; subtotal: number; discount: OrderDiscount | null; discountAmount: number; total: number; amountPaid: number; balanceDue: number;
  payment: { method: PayMethod; amountDue: number; amountReceived: number; change: number; referenceNo: string | null; confirmedBy: string; creditUsed?: number };
  cashierId: string; cashierName: string | null; shiftId: string; dateKey: string;
}

/** A paid order exactly like V1 writes it (createdAt / paidAt are added as server timestamps by the writer). */
export function buildOrder(input: OrderInput): OrderDoc {
  if (!input.items.length) throw new Error("The order is empty.");
  const sub = subtotal(input.items), t = total(input.items, input.discount), asked = input.creditUsed ?? 0;
  if (asked < 0 || asked > t) throw new Error("Credit used can't be more than the order.");
  if (asked && !input.customerId) throw new Error("Paying with credit needs a customer account.");
  if (asked && input.method !== "cash" && input.method !== "gcash_maya" && input.method !== "card" && input.method !== "credit") throw new Error("Credit can be combined with cash, GCash / Maya or card only.");
  const i: OrderInput = asked && asked === t ? { ...input, method: "credit" } : input;
  if (i.method === "credit" && asked && asked < t) throw new Error("Credit doesn't cover the whole order.");
  const used = i.method === "credit" ? 0 : asked, rest = t - used;
  const ref = i.referenceNo?.trim() || null;
  if (i.method === "gcash_maya" && !ref) throw new Error("Enter the GCash / Maya reference number.");
  if (i.method === "card" && !ref) throw new Error("Enter the card approval code or last 4 digits.");
  if (i.method === "cash" && i.received < rest) throw new Error(`Cash is short by ${rest - i.received} centavos.`);
  const charge = i.method === "charge";
  if (charge && !i.customerId) throw new Error("Charge needs a customer account.");
  if (i.method === "credit" && !i.customerId) throw new Error("Paying with credit needs a customer account.");
  const received = i.method === "credit" ? t : i.method === "voucher" ? 0 : i.received;
  return {
    memberId: i.memberId ?? null, orderNo: i.orderNo, status: charge ? "charged" : "paid", customerId: i.customerId ?? null, customerName: i.customerName?.trim() || null, creditOverride: i.creditOverride ?? null,
    items: i.items.map(({ track: _t, ...l }) => ({ ...l, lineTotal: lineTotal(l) })),
    subtotal: sub, discount: i.discount, discountAmount: discountAmount(sub, i.discount), total: t, amountPaid: charge ? 0 : t, balanceDue: charge ? t : 0,
    payment: { method: i.method, amountDue: t, amountReceived: charge ? 0 : received, change: i.method === "cash" ? i.received - rest : 0, referenceNo: charge || i.method === "credit" || i.method === "voucher" ? null : ref, confirmedBy: i.cashierId, ...(used ? { creditUsed: used } : {}) },
    cashierId: i.cashierId, cashierName: i.cashierName, shiftId: i.shiftId, dateKey: i.dateKey,
  };
}

interface VoidableOrder { status: string; payment?: { method?: string }; amountPaid?: number; openPlay?: unknown; slotCancelled?: unknown; items: { name?: string; booking?: unknown; plan?: unknown }[] }
/** Why V2 can't void this order yet (it can't undo the linked records), or null when it can. */
export function voidBlock(o: VoidableOrder): string | null {
  if (o.status === "void") return "This order is already void.";
  if ((o.status === "charged" || o.payment?.method === "charge") && (o.amountPaid ?? 0) > 0) return "Reverse this order's payments first.";
  if (o.slotCancelled) return "This Open Play slot was cancelled and credited. Void it in V1 for now.";
  return null;
}
