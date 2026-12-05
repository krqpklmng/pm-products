import { useSearchParams } from "react-router";
import { useState } from "react";
import { getDocs, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { isoPlus, PAY_SOURCES, todayISO } from "@pm/shared";
import { Banner, Button, Field, Icon, Sheet, toast } from "@pm/ui";
import { db } from "@/firebase/init";
import { col, ref, useLive } from "@/data/live";
import { audit } from "@/data/writes";
import { useTabLevel } from "@/lib/useTab";
import { useSession } from "@/stores/session";
import { ImportSection } from "./ImportSection";

type Any = { [k: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Col = [string, "t" | "m" | "n" | "d"];
const m = (c?: number | null) => (c == null ? null : c / 100);
const ts = (t?: { toDate?: () => Date } | null) => t?.toDate?.() ?? null;
const iso = (k?: string) => (k ? `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}` : "");
const PM: Record<string, string> = { cash: "Cash", gcash_maya: "GCash / Maya", card: "Card", charge: "Charge", credit: "Account credit", voucher: "Free pass" };
const SETS = [
  ["orders", "Orders", "One row per order"], ["items", "Order items", "One row per item sold"], ["payments", "Account payments", "Payments on charged orders"],
  ["restocks", "Restocks", "Deliveries and their cost"], ["expenses", "Expenses", "Bills and their payments"], ["payouts", "Coach payouts", "Weekly payouts"],
  ["consign", "Consignment", "Consignors, stock moves and payouts"],
  ["bookings", "Court bookings", "One row per court-hour"], ["openplay", "Open Play", "One row per player slot"], ["audit", "Audit log", "Every sensitive action"],
] as const;
type DS = (typeof SETS)[number][0];

async function build(tenant: string, pick: DS[], from: string, to: string, voids: boolean) {
  const dk = (d: string) => d.replaceAll("-", ""), g = (c: string, f: string, a: unknown, b: unknown) => getDocs(query(col(tenant, c), where(f, ">=", a), where(f, "<=", b))).then((s) => s.docs.map((x): Any => ({ ...(x.data() as Any), id: x.id })));
  const out: { name: string; cols: Col[]; rows: unknown[][] }[] = [];
  const os = pick.some((p) => p === "orders" || p === "items") ? (await g("orders", "dateKey", dk(from), dk(to))).filter((o) => voids || o.status !== "void").sort((a, b) => a.orderNo.localeCompare(b.orderNo)) : [];
  if (pick.includes("orders")) out.push({ name: "Orders", cols: [["Date", "t"], ["Order no.", "t"], ["Status", "t"], ["Customer", "t"], ["Items", "n"], ["Subtotal", "m"], ["Discount", "m"], ["Total", "m"], ["Paid", "m"], ["Balance", "m"], ["Payment", "t"], ["Reference", "t"], ["Cashier", "t"], ["Void reason", "t"], ["Time", "d"]],
    rows: os.map((o) => [iso(o.dateKey), o.orderNo, o.status, o.customerName ?? "", (o.items ?? []).reduce((s: number, l: Any) => s + l.qty, 0), m(o.subtotal), m(o.discountAmount), m(o.total), m(o.amountPaid), m(o.balanceDue), (PM[o.payment?.method] ?? "") + (o.payment?.creditUsed ? ` + credit ${m(o.payment.creditUsed)}` : ""), o.payment?.referenceNo ?? "", o.cashierName ?? "", o.voidReason ?? "", ts(o.createdAt)]) });
  if (pick.includes("items")) out.push({ name: "Order items", cols: [["Date", "t"], ["Order no.", "t"], ["Item", "t"], ["Options", "t"], ["Qty", "n"], ["Unit price", "m"], ["Line total", "m"], ["Note", "t"], ["Status", "t"]],
    rows: os.flatMap((o) => (o.items ?? []).map((l: Any) => [iso(o.dateKey), o.orderNo, l.name, (l.modifiers ?? []).map((x: Any) => x.name).join(", "), l.qty, m(l.unitPrice), m(l.lineTotal ?? l.unitPrice * l.qty), l.note ?? "", o.status])) });
  if (pick.includes("payments")) { const L = await g("settlements", "createdAt", new Date(`${from}T00:00`), new Date(`${to}T23:59:59`));
    out.push({ name: "Account payments", cols: [["Time", "d"], ["Amount", "m"], ["Method", "t"], ["Reference", "t"], ["Status", "t"], ["Reversal reason", "t"]], rows: L.map((x) => [ts(x.createdAt), m(x.amount), PM[x.method] ?? x.method, x.referenceNo ?? "", x.status, x.reverseReason ?? ""]) }); }
  if (pick.includes("restocks")) { const L = (await g("restocks", "dateKey", dk(from), dk(to))).filter((r) => voids || r.status !== "void");
    out.push({ name: "Restocks", cols: [["Date", "t"], ["Supplier", "t"], ["Reference", "t"], ["Items", "t"], ["Items cost", "m"], ["Other charges", "m"], ["Total", "m"], ["Payment", "t"], ["Paid from", "t"], ["Status", "t"]],
      rows: L.map((r) => [r.date, r.supplier ?? "", r.refNo ? `${r.refType ?? ""} ${r.refNo}`.trim() : "", (r.items ?? []).map((i: Any) => `${i.qty} ${i.name} @ ${(i.unitCost / 100).toFixed(2)}`).join("; "), m(r.itemsTotal), m(r.chargesTotal), m(r.total), r.payment?.status ?? "", PAY_SOURCES[r.payment?.source as keyof typeof PAY_SOURCES] ?? "", r.status]) }); }
  if (pick.includes("expenses")) { const L = (await g("expenses", "dateKey", dk(from), dk(to))).filter((r) => voids || r.status !== "void");
    out.push({ name: "Expenses", cols: [["Date", "t"], ["Due", "t"], ["Category", "t"], ["Paid to", "t"], ["What for", "t"], ["Amount", "m"], ["Paid", "m"], ["Balance", "m"], ["Status", "t"], ["Reference", "t"]],
      rows: L.map((e) => [e.date, e.dueDate ?? "", e.category, e.payee ?? "", e.description, m(e.amount), m(e.paid), m(e.amount - (e.paid ?? 0)), e.status, e.refNo ?? ""]) }); }
  if (pick.includes("payouts")) { const L = (await g("coachPayouts", "weekKey", dk(isoPlus(from, -6)), dk(to))).filter((p) => p.status !== "void");
    out.push({ name: "Coach payouts", cols: [["Week of", "t"], ["Coach", "t"], ["Sessions", "n"], ["Sessions total", "m"], ["Adjustments", "m"], ["Total", "m"], ["Status", "t"]],
      rows: L.map((p) => [p.weekStart, p.coachName, (p.sessions ?? []).length, m(p.sessionsTotal), m((p.adjustments ?? []).reduce((s: number, a: Any) => s + a.amount, 0)), m(p.total), p.status === "final" ? "Final" : "Draft"]) }); }
  if (pick.includes("consign")) {
    const { consignors, consign, products } = useLive.getState(), name = (id: string) => products.find((p) => p.id === id)?.name ?? id;
    out.push({ name: "Consignors", cols: [["Consignor", "t"], ["Contact", "t"], ["Active", "t"], ["Items", "t"]],
      rows: consignors.map((c) => [c.name, c.contact ?? "", c.active ? "Yes" : "No", Object.entries(consign).filter(([, i]) => i.active && i.consignorId === c.id).map(([id, i]) => `${name(id)} @ ${(i.cost / 100).toFixed(2)}`).join("; ")]) });
    const M = (await g("consignMoves", "dateKey", dk(from), dk(to))).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    out.push({ name: "Consignment moves", cols: [["Date", "t"], ["Type", "t"], ["Consignor", "t"], ["Item", "t"], ["Qty", "n"], ["Consignor price", "m"], ["Amount", "m"], ["Order no.", "t"], ["Reason", "t"], ["Staff", "t"], ["In a payout", "t"]],
      rows: M.map((x) => [x.date, x.type, x.consignorName, x.productName, x.qty, m(x.cost), m(x.amount), x.orderNo ?? "", x.reason ?? "", x.staffName ?? "", x.payoutId ? "Yes" : "No"]) });
    const P = (await g("consignPayouts", "upToKey", dk(from), dk(to))).filter((p) => p.status !== "void");
    out.push({ name: "Consignment payouts", cols: [["Up to", "t"], ["Consignor", "t"], ["Lines", "n"], ["Lines total", "m"], ["Adjustments", "m"], ["Total", "m"], ["Status", "t"]],
      rows: P.map((p) => [p.upTo, p.consignorName, (p.moveIds ?? []).length, m(p.linesTotal), m(p.total - p.linesTotal), m(p.total), p.status === "final" ? "Final" : "Draft"]) }); }
  if (pick.includes("bookings")) { const L = await g("courtBookings", "date", from, to);
    out.push({ name: "Court bookings", cols: [["Date", "t"], ["Hour", "n"], ["Court", "n"], ["Customer", "t"], ["Item", "t"], ["Coach", "t"], ["Status", "t"], ["Order no.", "t"], ["Mobile", "t"]],
      rows: L.sort((a, b) => (a.date + a.hour).localeCompare(b.date + b.hour)).map((x) => [x.date, x.hour, x.court, x.customerName ?? "", x.product ?? "", x.coachName ?? "", x.status, x.orderNo ?? "", x.phone ?? ""]) }); }
  if (pick.includes("openplay")) { const L = await g("openPlayPaid", "dateKey", dk(from), dk(to));
    out.push({ name: "Open Play", cols: [["Date", "t"], ["Session", "t"], ["Player", "t"], ["Reclub", "t"], ["Payment", "t"], ["Voucher", "t"], ["Order no.", "t"], ["Checked in", "t"]],
      rows: L.map((x) => [iso(x.dateKey), x.label ?? x.session, x.name, x.handle ? `@${x.handle}` : "", PM[x.payMethod] ?? x.payMethod ?? "", x.voucher ?? "", x.orderNo ?? "", x.checkedIn ? "Yes" : "No"]) }); }
  if (pick.includes("audit")) { const L = await g("auditLog", "at", new Date(`${from}T00:00`), new Date(`${to}T23:59:59`));
    out.push({ name: "Audit log", cols: [["Time", "d"], ["Who", "t"], ["Type", "t"], ["What happened", "t"], ["Reason", "t"]], rows: L.sort((a, b) => (a.at?.toMillis?.() ?? 0) - (b.at?.toMillis?.() ?? 0)).map((x) => [ts(x.at), x.actorName ?? "", x.type, x.summary, x.reason ?? ""]) }); }
  const { Workbook } = await import("exceljs"), wb = new Workbook();
  out.forEach((s) => {
    const ws = wb.addWorksheet(s.name, { views: [{ state: "frozen", ySplit: 1, showGridLines: false }] });
    ws.columns = s.cols.map(([h, t]) => ({ header: h, width: Math.max(12, h.length + 4, ...s.rows.slice(0, 200).map((r) => String(r[s.cols.findIndex((c) => c[0] === h)] ?? "").length + 2)), style: t === "m" ? { numFmt: "#,##0.00" } : t === "d" ? { numFmt: "yyyy-mm-dd h:mm AM/PM" } : {} }));
    s.rows.forEach((r) => ws.addRow(r));
    const H = ws.getRow(1); H.height = 26; H.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF15803D" } }; c.alignment = { vertical: "middle" }; });
  });
  const buf = await wb.xlsx.writeBuffer(), a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  a.download = `${(useLive.getState().settings.venueName as string || "PickleManage").replace(/[^\w]+/g, "-")}_Data_${from === to ? from : `${from}_to_${to}`}.xlsx`;
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return out.reduce((s, x) => s + x.rows.length, 0);
}

async function wipe(tenant: string, names: string[]) {
  const out: Record<string, number> = {}, failed: string[] = [];
  for (const n of names) {
    try { const ds = (await getDocs(col(tenant, n))).docs; for (let i = 0; i < ds.length; i += 450) { const b = writeBatch(db); ds.slice(i, i + 450).forEach((d) => b.delete(d.ref)); await b.commit(); } out[n] = ds.length; }
    catch (e) { out[n] = 0; failed.push(`${n}: ${(e as Error).message}`); }
  }
  return { out, failed };
}
const EVERYTHING = ["orders", "settlements", "openPlayPaid", "counters", "customers", "duesPayments", "vouchers", "voucherUses", "restocks", "stockMovements", "shifts", "courtBookings", "busy", "openPlayActive", "openPlayManual", "queuePlayers", "queueMatches", "queueLogs", "expenses", "expensePayments", "coachPayouts", "memberships", "auditLog", "ledgerEntries", "ledgerAccounts", "ledgerOpenings", "consignMoves", "consignPayouts", "consignItems", "consignors"];
const WIPES = [
  ["orders", "Delete all orders", "Removes every order, payments on charged orders, Open Play payment records and order counters. Account balances go back to ₱0. Stock, shifts and accounts stay.", ["orders", "settlements", "openPlayPaid", "counters"]],
  ["accounts", "Delete all accounts", "Removes every customer account, their dues payments and memberships. Past orders keep the customer's name.", ["customers", "duesPayments", "memberships"]],
  ["vouchers", "Delete vouchers data", "Removes every voucher code and the free pass log. Orders paid with a voucher stay.", ["vouchers", "voucherUses"]],
  ["ledger", "Delete ledger data", "Removes every ledger entry, account and starting balance. The Ledger goes back to setup. Orders, expenses and restocks stay.", ["ledgerEntries", "ledgerAccounts", "ledgerOpenings"]],
  ["logs", "Delete all logs", "Removes the audit log and the queue log. One new entry records that the logs were cleared.", ["auditLog", "queueLogs"]],
  ["items", "Delete all items", "Removes every item, category and option, the stock history, and all consignment: consignors, consigned items, stock moves and payouts, including anything still owed. Orders and restocks keep the item names.", ["products", "categories", "modifierGroups", "stockMovements", "consignItems", "consignors", "consignMoves", "consignPayouts"]],
  ["all", "Delete everything except items", "Keeps the menu, staff, settings, permissions and recurring bills. Deletes all other records, including the ledger, consignors and consignment setup. Every item's stock goes to 0 and its last cost is cleared.", EVERYTHING],
] as const;

/** Settings › Download data (a formatted Excel file), and with ?delete, Settings › Delete data for owners (V1 Data). */
export default function DataPage() {
  const tenant = useLive((s) => s.tenant)!;
  const owner = ["owner", "superadmin"].includes(useSession((s) => s.claims?.r) ?? "");
  const del = useSearchParams()[0].has("delete") && owner;
  const [pick, setPick] = useState<Set<DS>>(new Set<DS>(["orders", "items"]));
  const [from, setFrom] = useState(`${todayISO().slice(0, 8)}01`), [to, setTo] = useState(todayISO()), [voids, setVoids] = useState(false), [busy, setBusy] = useState(false);
  const [w, setW] = useState<(typeof WIPES)[number] | null>(null), [typed, setTyped] = useState(""), [wbusy, setWbusy] = useState(false), [msg, setMsg] = useState("");
  async function dl() { setBusy(true); try { const n = await build(tenant, [...pick], from, to, voids); toast(`Downloaded ${n.toLocaleString()} rows`); } catch (e) { toast(`Download didn't work: ${(e as Error).message}`, "error"); } setBusy(false); }
  async function run() {
    if (!w) return; setWbusy(true);
    const { out, failed } = await wipe(tenant, [...w[3]]), { customers, products } = useLive.getState();
    if (w[0] === "orders") { const L = customers.filter((c) => c.balance); for (let i = 0; i < L.length; i += 450) { const b = writeBatch(db); L.slice(i, i + 450).forEach((c) => b.update(ref(tenant, "customers", c.id), { balance: 0, updatedAt: serverTimestamp() })); await b.commit(); } }
    if (w[0] === "all") for (let i = 0; i < products.length; i += 450) { const b = writeBatch(db); products.slice(i, i + 450).forEach((p) => b.update(ref(tenant, "products", p.id), { sold: false, ...(p.trackStock ? { stockQty: 0, lastCost: null, lastCostAt: null, lastRestockAt: null, lastSupplier: null } : {}) })); await b.commit(); }
    if ((w[0] === "ledger" || w[0] === "all") && useLive.getState().settings.cardAccountId) await updateDoc(ref(tenant, "settings", "main"), { cardAccountId: null }).catch(() => {});
    const tot = Object.values(out).reduce((s, x) => s + x, 0), b = writeBatch(db); audit(b, `${w[1].toLowerCase()} (${tot} records)`, "testing", "settings", "data", w[0]); await b.commit().catch(() => {});
    setMsg(`Deleted ${tot.toLocaleString()} records.${failed.length ? ` Not finished: ${failed.join("; ")}. Run it again to finish the rest.` : ""}`); setW(null); setTyped(""); setWbusy(false);
  }
  const P = pick, consOn = useTabLevel("a_cons") !== "hide", canImport = useTabLevel("a_data") === "edit";
  return (
    <div className="mx-auto max-w-3xl px-5 py-5">
      {del || !canImport ? null : <ImportSection />}
      {del ? null : <section className="rounded-[var(--radius-card)] border border-border p-5">
        <h2 className="text-[17px] font-semibold">Download data</h2>
        <p className="mb-4 text-[15px] text-muted">One Excel file with a sheet for each item you pick. Amounts are in pesos.</p>
        <div className="grid gap-2 sm:grid-cols-3">{SETS.filter(([k]) => k !== "consign" || consOn).map(([k, n, h]) => { const on = P.has(k); return (
          <button key={k} aria-pressed={on} onClick={() => { const x = new Set(P); on ? x.delete(k) : x.add(k); setPick(x); }} className={`flex items-start gap-2 rounded-[var(--radius-field)] border-2 p-3 text-left ${on ? "border-accent bg-accent-soft" : "border-border"}`}>
            <Icon name={on ? "check_box" : "check_box_outline_blank"} className={on ? "text-accent" : "text-muted"} /><span><b className="block text-[15px] font-medium">{n}</b><span className="text-[12px] text-muted">{h}</span></span></button>); })}</div>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <Field label="From" type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
          <Field label="To" type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value < from ? from : e.target.value)} />
          <label className="flex min-h-12 items-center gap-2 text-[15px]"><input type="checkbox" checked={voids} onChange={(e) => setVoids(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />Include voided records</label>
        </div>
        <Button className="mt-4" busy={busy} disabled={!P.size} onClick={() => void dl()}><Icon name="download" />Download Excel file</Button>
      </section>}
      {del ? (
        <section className="rounded-[var(--radius-card)] border border-danger/30 p-5">
          <h2 className="text-[17px] font-semibold text-danger">Delete data</h2>
          <p className="mb-4 text-[15px] text-muted">For testing and starting fresh. Deleted data can't be restored. Download a copy first.</p>
          {msg ? <Banner icon="check_circle">{msg}</Banner> : null}
          <div className="grid gap-2">{WIPES.map((x) => (
            <div key={x[0]} className="flex flex-wrap items-center gap-3 rounded-[var(--radius-field)] bg-bg p-3.5">
              <span className="min-w-0 flex-1"><b className="block font-medium">{x[1]}</b><span className="text-[13px] text-muted">{x[2]}</span></span>
              <Button variant="plain" className="!text-danger" onClick={() => { setW(x); setTyped(""); }}>{x[1]}</Button>
            </div>))}</div>
        </section>
      ) : null}
      {w ? (
        <Sheet open onClose={() => !wbusy && setW(null)} title={w[1]} footer={<Button variant="danger" className="w-full" busy={wbusy} disabled={typed.trim() !== "DELETE"} onClick={() => void run()}>{w[1]}</Button>}>
          <p className="mb-3 text-[15px]">{w[2]}</p>
          <Field label='Type DELETE to confirm' value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
        </Sheet>
      ) : null}
    </div>
  );
}
