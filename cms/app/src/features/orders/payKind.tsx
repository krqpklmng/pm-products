import { Icon } from "@pm/ui";
import type { Order } from "@/data/live";

/** How an order was paid, as staff see it. Vouchers have a code; free passes don't. */
export const PAY_KINDS = {
  cash: ["Cash", "payments", "var(--color-pay-cash)"],
  gcash_maya: ["GCash / Maya", "qr_code_2", "var(--color-pay-ewallet)"],
  card: ["Card", "credit_card", "var(--color-pay-card)"],
  charge: ["Charge", "receipt_long", "var(--color-muted)"],
  credit: ["Credit", "account_balance_wallet", "var(--color-pay-credit)"],
  voucher: ["Voucher", "confirmation_number", "var(--color-pay-voucher)"],
  free: ["Free pass", "redeem", "var(--color-pay-voucher)"],
} as const;
export type PayKind = keyof typeof PAY_KINDS;

type O = Pick<Order, "payment" | "discount">;
export function payKind(o: O): PayKind | null {
  const m = o.payment?.method as string | undefined;
  if (m === "voucher") return o.discount?.reason?.startsWith("Voucher ") ? "voucher" : "free";
  return m && m in PAY_KINDS ? (m as PayKind) : null;
}
/** Orders partly paid with credit count under their main method and under Credit. */
export const paidBy = (o: O, k: PayKind) => payKind(o) === k || (k === "credit" && !!o.payment?.creditUsed);
export const payText = (o: O) => { const k = payKind(o); return (k ? PAY_KINDS[k][0] : o.payment?.method ?? "") + (o.payment?.creditUsed ? " + credit" : ""); };

/** Icon and name; icon only on phones. */
export function PayChip({ o }: { o: O }) {
  const k = payKind(o), text = payText(o);
  if (!k) return <span className="w-7 shrink-0 sm:w-[156px]" />;
  const [label, icon, color] = PAY_KINDS[k];
  return (
    <span className="w-7 shrink-0 sm:w-[156px]" title={text}>
      <span style={{ ["--mc" as string]: color }} className="inline-flex h-7 max-w-full items-center justify-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--mc)_11%,white)] px-1.5 text-[13px] font-medium text-[color-mix(in_srgb,var(--mc)_78%,black)] sm:px-2.5">
        <Icon name={icon} size={16} /><span className="hidden truncate sm:inline">{label}</span>
        {o.payment?.creditUsed ? <span className="hidden sm:inline-flex"><Icon name="account_balance_wallet" size={16} /></span> : null}
      </span>
    </span>
  );
}
