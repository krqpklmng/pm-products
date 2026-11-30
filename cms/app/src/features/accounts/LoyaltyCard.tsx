import { useState } from "react";
import { query, where } from "firebase/firestore";
import { loyaltyEvery, loyaltyStamps, todayISO, voucherStatus, type Account, type Voucher } from "@pm/shared";
import { Button, Icon, toast } from "@pm/ui";
import { col, useLive, type Order } from "@/data/live";
import { generateLoyaltyVoucher } from "@/data/loyaltyWrites";
import { useLiveQuery } from "@/data/useQuery";

const copy = (code: string) => navigator.clipboard?.writeText(code).then(() => toast(`${code} copied`), () => toast("Copy didn't work. Write the code down instead.", "error"));

/** One-line stamp card of an account, and its unused loyalty vouchers. `orders` is null while loading. */
export function LoyaltyCard({ c, orders, ro }: { c: Account; orders: Order[] | null; ro: boolean }) {
  const { tenant, settings } = useLive();
  const [busy, setBusy] = useState(false);
  const vouchers = useLiveQuery<Voucher & { source?: string }>(tenant ? query(col(tenant, "vouchers"), where("customerId", "==", c.id)) : null, [tenant, c.id]);
  const every = loyaltyEvery(settings), n = orders ? loyaltyStamps(orders, c.loyaltyUsed) : 0, shown = Math.min(n, every), ready = n >= every;
  const open = vouchers.rows.filter((v) => v.source === "loyalty" && voucherStatus(v, todayISO()) === "unused");

  async function generate() {
    if (!window.confirm(`Generate a free Open Play voucher for ${c.name}? This uses ${every} stamps.`)) return;
    setBusy(true);
    try { toast(`Voucher ${await generateLoyaltyVoucher(c)} generated`); }
    catch (e) {
      const { code, message } = e as { code?: string; message: string };
      toast(`Voucher not generated. ${code === "unavailable" ? "Connect to the internet and try again." : message}`, "error");
    }
    finally { setBusy(false); }
  }

  return (
    <section aria-label="Loyalty Points" className="divide-y divide-line rounded-[var(--radius-field)] border border-line">
      <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2">
        <span className="text-[15px] font-semibold">Loyalty</span>
        {every <= 10 ? (
          <span aria-hidden className="flex gap-1">{Array.from({ length: every }, (_, i) => <span key={i} className={`size-3.5 rounded-full border-2 ${i < shown ? "border-accent bg-accent" : "border-muted"}`} />)}</span>
        ) : (
          <span aria-hidden className="h-2 w-28 overflow-hidden rounded-full bg-fill"><span className="block h-full bg-accent" style={{ width: `${(shown / every) * 100}%` }} /></span>
        )}
        <span className="text-[14px] text-muted num">{!orders ? "Loading…" : `${n} of ${every}`}</span>
        {ready && !ro ? <Button className="ml-auto" busy={busy} onClick={() => void generate()}><Icon name="redeem" />Generate voucher</Button> : ready ? <span className="ml-auto text-[14px] font-medium text-accent">Free Open Play ready</span> : null}
      </div>
      {open.map((v) => (
        <div key={v.code} className="flex min-h-12 items-center gap-3 px-4 py-1">
          <p className="min-w-0 flex-1"><span className="block font-mono font-semibold">{v.code}</span><span className="block text-[13px] text-muted">Unused voucher{v.expires ? `, expires ${new Date(v.expires + "T00:00").toLocaleDateString("en-PH", { dateStyle: "medium" })}` : ""}</span></p>
          <button aria-label={`Copy ${v.code}`} title="Copy code" onClick={() => void copy(v.code!)} className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="content_copy" /></button>
        </div>
      ))}
    </section>
  );
}
