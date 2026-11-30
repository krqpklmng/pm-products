import { useState } from "react";
import type { Account } from "@pm/shared";
import { Banner, Button, Segmented, Sheet, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { isUnpaid, type PaidDoc } from "@/data/openplay";
import { checkIn, checkOut, setLevelAtCheckIn, settleSlot } from "@/data/opWrites";
import { Avatar } from "./Avatar";
import { LevelSheet } from "./LevelSheet";

const PAY: Record<string, string> = { cash: "Cash", gcash_maya: "GCash / Maya", voucher: "Free pass", credit: "Account credit", charge: "Settle later" };
const at = (t?: { toMillis(): number } | null) => (t ? new Date(t.toMillis()).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }) : "");

/** Check-in starts with a level; settle-later slots are paid first (V1 checkIn). */
export function useCheckIn() {
  const customers = useLive((s) => s.customers);
  const [gate, setGate] = useState<{ pd: PaidDoc; acct: Account | null } | null>(null);
  const start = (pd: PaidDoc) => {
    const c = customers.find((x) => x.id === pd.cid) ?? customers.find((x) => pd.handle && x.reclubHandle === pd.handle) ?? customers.find((x) => x.name === pd.name) ?? null;
    if (!c?.level) { setGate({ pd, acct: c }); return false; }
    checkIn(pd, true, c.id);
    return true;
  };
  const sheet = gate ? (
    <LevelSheet open name={gate.pd.name} onClose={() => setGate(null)}
      onSave={(lv) => { const id = setLevelAtCheckIn(gate.acct, gate.pd.name, gate.pd.guest ? null : gate.pd.avatar ?? null, lv, gate.pd.guest ? null : gate.pd.handle ?? null); checkIn(gate.pd, true, id); setGate(null); toast(`${gate.pd.name} checked in`, "ok"); }} />
  ) : null;
  return { start, sheet };
}

/** A paid slot: payment details, check in / out, settle a pay-later slot. */
export function SlotSheet({ pd, onClose, onMove }: { pd: PaidDoc; onClose: () => void; onMove?: () => void }) {
  const { start, sheet } = useCheckIn();
  const unpaid = isUnpaid(pd);
  const [settling, setSettling] = useState(false);
  const [m, setM] = useState<"cash" | "gcash_maya">("cash");
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const free = pd.payMethod === "voucher";

  async function settle() {
    setBusy(true);
    try { const r = await settleSlot(pd, m, m === "gcash_maya" ? ref.trim() : null); toast(r === "already" ? "This is already paid." : `${pd.name} paid`, "ok"); onClose(); }
    catch (e) { toast((e as Error).message, "error"); }
    setBusy(false);
  }

  if (sheet) return sheet;
  return (
    <Sheet open onClose={onClose} title={pd.name}
      footer={settling ? (
        <Button className="w-full" busy={busy} disabled={m === "gcash_maya" && !ref.trim()} onClick={() => void settle()}>Confirm payment</Button>
      ) : unpaid ? (
        <Button className="w-full" onClick={() => setSettling(true)}>Record payment</Button>
      ) : !pd.checkedIn ? (
        <Button className="w-full" onClick={() => { if (start(pd)) { onClose(); toast(`${pd.name} checked in`, "ok"); } }}>Check in</Button>
      ) : !pd.checkedOut ? (
        <div className="grid gap-2">
          <Button variant="tinted" className="w-full" onClick={() => { checkOut(pd, true); onClose(); toast(`${pd.name} checked out`, "ok"); }}>Check out</Button>
          <Button variant="plain" className="w-full" onClick={() => { checkIn(pd, false); onClose(); }}>Undo check-in</Button>
        </div>
      ) : (
        <Button variant="tinted" className="w-full" onClick={() => { checkOut(pd, false); onClose(); }}>Check back in</Button>
      )}>
      <div className="flex items-center gap-3">
        <Avatar name={pd.name} src={pd.avatar} size={52} />
        <div className="min-w-0">
          <div className="truncate text-[15px] text-muted">{pd.handle ? `@${pd.handle}` : pd.guest ? "+1 guest" : "No Reclub ID"}</div>
          <div className="text-[15px]">{pd.label}</div>
        </div>
      </div>
      <dl className="mt-4 divide-y divide-line rounded-[var(--radius-card)] border border-border text-[15px]">
        <Row k="Payment" v={unpaid ? <span className="font-medium text-warn">Not paid yet</span> : free ? (pd.voucher ? `Voucher ${pd.voucher}` : "Free pass") : PAY[pd.payMethod ?? ""] ?? pd.payMethod} />
        {pd.payRef ? <Row k="Reference" v={pd.payRef} /> : null}
        {pd.orderNo ? <Row k="Order" v={`#${pd.orderNo.split("-").pop()}`} /> : null}
        {pd.transferredFrom ? <Row k="Transferred from" v={pd.transferredFrom.name} /> : null}
        <Row k="Checked in" v={pd.checkedIn ? at(pd.checkedInAt) || "Yes" : "Not yet"} />
        {pd.checkedOut ? <Row k="Checked out" v={at(pd.checkedOutAt) || "Yes"} /> : null}
      </dl>
      {onMove && !pd.checkedIn && !pd.checkedOut && !settling ? <Button variant="plain" className="mt-3 w-full !text-danger" onClick={onMove}>Cancel or transfer slot</Button> : null}
      {unpaid && !settling ? <p className="mt-3 text-[14px] text-muted">Record the payment before checking in.</p> : null}
      {settling ? (
        <div className="mt-4 grid gap-3">
          <Segmented label="Payment method" value={m} onChange={setM} options={[["cash", "Cash"], ["gcash_maya", "GCash / Maya"]]} />
          {m === "cash" ? null : (
                      <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Reference no." aria-label="GCash / Maya reference no." className="min-h-12 w-full rounded-[var(--radius-field)] bg-fill px-4 outline-none ring-accent focus:ring-2" />
          )}
          <Banner icon="info">Collect the full Open Play amount. It's recorded against this slot's order.</Banner>
        </div>
      ) : null}
    </Sheet>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex min-h-11 items-center justify-between gap-3 px-3.5"><dt className="text-muted">{k}</dt><dd className="truncate text-right font-medium">{v}</dd></div>;
}
export const payLabel = (pd: PaidDoc) => (isUnpaid(pd) ? "Unpaid" : pd.payMethod === "voucher" ? "Free" : PAY[pd.payMethod ?? ""] ?? "Paid");
