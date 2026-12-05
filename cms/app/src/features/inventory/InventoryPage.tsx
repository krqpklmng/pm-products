import { useMemo, useState } from "react";
import { orderBy, query, where, limit } from "firebase/firestore";
import { groupVariants, marginPct, peso, soldBy, stockStatus, todayISO, isoPlus, type MenuItem, type StockStatus } from "@pm/shared";
import { Banner, Button, Field, Icon, Segmented, Sheet, toast } from "@pm/ui";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { adjustStock, payRestock, voidRestock, type Restock } from "@/data/invWrites";
import { useTabLevel } from "@/lib/useTab";
import { needsRef, paidFromName, type PayFrom } from "@/data/ledger";
import { RestockSheet, SourcePicker } from "./RestockSheet";

type P = MenuItem & { id: string };
const ST: Record<string, [string, string]> = { ok: ["In stock", "text-accent"], low: ["Low", "text-warn"], out: ["Out", "text-danger"], neg: ["Negative", "text-danger"] };
const MV: Record<string, string> = { sale: "Sold", void_return: "Void returned", restock: "Restock", restock_edit: "Restock edited", restock_void: "Restock voided", spoilage: "Spoilage or loss", correction: "Counted" };
const WORST: StockStatus[] = ["neg", "out", "low", "ok"];
const ts = (t?: { toMillis(): number } | null) => (t ? new Date(t.toMillis()).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "now");

/** Inventory: stock on hand, restocks and adjustments (V1 admin Inventory). `tab` is inv (POS) or a_inv (admin). */
export function InventoryPage({ tab = "a_inv" }: { tab?: "inv" | "a_inv" }) {
  const edit = useTabLevel(tab) === "edit";
  const { tenant, products, categories } = useLive();
  const [view, setView] = useState<"items" | "restocks">("items");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [st, setSt] = useState("all");
  const [item, setItem] = useState<P | null>(null);
  const [shut, setShut] = useState<string[]>([]);
  const [rs, setRs] = useState<{ ex: Restock | null; pre?: string } | null>(null);
  const [rv, setRv] = useState<Restock | null>(null);
  const [from, setFrom] = useState(isoPlus(todayISO(), -30)), [to, setTo] = useState(todayISO());
  const tracked = products.filter((p) => p.trackStock && p.type !== "package") as P[];
  const orders = useLiveQuery<{ status: string; items: { productId: string; qty: number }[] }>(tenant && view === "items" ? query(col(tenant, "orders"), where("dateKey", ">=", isoPlus(todayISO(), -29).replaceAll("-", ""))) : null, [tenant, view]);
  const sold = useMemo(() => soldBy(orders.rows), [orders.rows]);
  const unpaid = useLiveQuery<Omit<Restock, "id">>(tenant ? query(col(tenant, "restocks"), where("payment.status", "==", "unpaid")) : null, [tenant]);
  const restocks = useLiveQuery<Omit<Restock, "id">>(tenant && view === "restocks" ? query(col(tenant, "restocks"), where("date", ">=", from), where("date", "<=", to)) : null, [tenant, view, from, to]);
  const unpaidL = unpaid.rows.filter((r) => r.status !== "void");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean), cn = (id: string) => categories.find((c) => c.id === id)?.name ?? "";
  const list = tracked.filter((p) => (cat === "all" || p.categoryId === cat) && (st === "all" || (st === "out" ? ["out", "neg"].includes(stockStatus(p)) : stockStatus(p) === st)) && words.every((w) => `${p.name} ${cn(p.categoryId)}`.toLowerCase().includes(w))).sort((a, b) => a.name.localeCompare(b.name));
  const value = tracked.reduce((s, p) => s + Math.max(0, p.stockQty ?? 0) * (p.lastCost ?? 0), 0);
  const lows = tracked.filter((p) => stockStatus(p) === "low").length, outs = tracked.filter((p) => ["out", "neg"].includes(stockStatus(p))).length;

  const row = (p: P, size?: string) => { const s = stockStatus(p), m = marginPct(p); return (
              <tr key={p.id} onClick={() => setItem(p)} className="cursor-pointer border-t border-line hover:bg-bg">
                <td className={`py-2.5 pr-3.5 ${size ? "pl-12" : "pl-3.5"}`}><b className="font-medium">{size ?? p.name}</b>{size ? null : <div className="text-[13px] text-muted">{cn(p.categoryId)}</div>}</td>
                <td className="num px-3.5 text-right font-semibold">{p.stockQty ?? 0}</td>
                <td className={`px-3.5 text-[14px] font-medium ${ST[s]![1]}`}>{ST[s]![0]}</td>
                <td className="num px-3.5 text-right">{p.lastCost != null ? peso(p.lastCost) : "—"}</td>
                <td className="num px-3.5 text-right">{peso(p.price)}</td>
                <td className={`num px-3.5 text-right ${m != null && m < 0 ? "text-danger" : ""}`}>{m != null ? `${m}%` : "—"}</td>
                <td className="num px-3.5 text-right">{orders.loading ? "…" : sold[p.id] ?? 0}</td>
                <td className="px-3.5 text-[14px] text-muted">{p.lastRestockAt ?? "—"}</td>
              </tr>); };
  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented label="View" value={view} onChange={setView} options={[["items", "Items"], ["restocks", "Restocks"]]} />
        {view === "items" ? (
          <>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search item" aria-label="Search item" className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-field)] bg-fill px-3.5 outline-none ring-accent focus:ring-2 sm:max-w-xs" />
            <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none">
              <option value="all">All categories</option>{categories.filter((c) => tracked.some((p) => p.categoryId === c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select aria-label="Stock status" value={st} onChange={(e) => setSt(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none">
              {[["all", "All statuses"], ["ok", "In stock"], ["low", "Low"], ["out", "Out or negative"]].map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <input type="date" aria-label="From" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" />
            <span className="text-muted">to</span>
            <input type="date" aria-label="To" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" />
          </div>
        )}
        {edit ? <Button className="ml-auto" onClick={() => setRs({ ex: null })}><Icon name="add" />Restock</Button> : null}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[["Stock value", peso(value), "at last cost"], ["Low", String(lows), "items"], ["Out", String(outs), "items"], ["Unpaid restocks", String(unpaidL.length), peso(unpaidL.reduce((s, r) => s + r.total, 0))]].map(([k, v, s]) => (
          <div key={k} className="rounded-[var(--radius-card)] bg-bg px-3.5 py-3"><div className="text-[13px] text-muted">{k}</div><div className={`num text-[22px] font-semibold ${(k === "Out" && outs) || (k === "Unpaid restocks" && unpaidL.length) ? "text-warn" : ""}`}>{v}</div><div className="text-[12px] text-muted">{s}</div></div>
        ))}
      </div>
      {unpaidL.length && view === "items" ? <Banner kind="warn" icon="receipt_long">{unpaidL.length} restock{unpaidL.length > 1 ? "s" : ""} not paid yet. <button className="font-semibold underline" onClick={() => setView("restocks")}>See restocks</button></Banner> : null}

      {view === "items" ? (
        <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border">
          <table className="w-full min-w-[720px] text-[15px]">
            <thead><tr className="bg-bg text-left text-[13px] text-muted">{["Item", "On hand", "Status", "Last cost", "Price", "Margin", "Sold, 30 days", "Last restock"].map((h, i) => <th key={h} className={`h-11 px-3.5 font-semibold ${i && i !== 2 && i !== 7 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody>{groupVariants(list).flatMap((g) => "kind" in g ? [(() => { const s = WORST.find((w) => g.sizes.some((p) => stockStatus(p) === w))!, open = !shut.includes(g.key); return (
              <tr key={g.key} onClick={() => setShut(open ? [...shut, g.key] : shut.filter((k) => k !== g.key))} className="cursor-pointer border-t border-line bg-bg" aria-expanded={open}>
                <td className="px-3.5 py-2.5"><b className="font-semibold"><Icon name={open ? "expand_more" : "chevron_right"} size={20} className="mr-1 align-[-5px] text-muted" />{g.group}</b><div className="pl-6 text-[13px] text-muted">{cn(g.categoryId)}, {g.sizes.length} sizes</div></td>
                <td className="num px-3.5 text-right font-semibold">{g.sizes.reduce((t, p) => t + (p.stockQty ?? 0), 0)}</td>
                <td className={`px-3.5 text-[14px] font-medium ${ST[s]![1]}`}>{ST[s]![0]}</td>
                <td colSpan={3} />
                <td className="num px-3.5 text-right">{orders.loading ? "…" : g.sizes.reduce((t, p) => t + (sold[p.id] ?? 0), 0)}</td>
                <td />
              </tr>); })(), ...(shut.includes(g.key) ? [] : g.sizes.map((p) => row(p, p.variant!.label)))] : [row(g)])}
              {!list.length ? <tr><td colSpan={8} className="p-8 text-center text-muted">{tracked.length ? "No items match. Clear the search or filters." : 'No tracked items yet. Turn on "Track stock" for a product in Menu.'}</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
          {[...unpaidL.filter((r) => !restocks.rows.some((x) => x.id === r.id)), ...restocks.rows].sort((a, b) => b.date.localeCompare(a.date)).map((r) => (
            <li key={r.id}><button onClick={() => setRv(r)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
              <span className="min-w-0 flex-1"><b className={`block truncate font-medium ${r.status === "void" ? "line-through opacity-60" : ""}`}>{r.supplier ?? "No supplier"}{r.refNo ? `, ${r.refType ?? ""} ${r.refNo}` : ""}</b>
                <span className="block truncate text-[13px] text-muted">{r.date}, {r.items.map((i) => `${i.qty} ${i.name}`).join(", ")}</span></span>
              <span className="text-right"><span className="num block font-semibold">{peso(r.total)}</span>
                <span className={`text-[13px] ${r.status === "void" ? "text-muted" : r.payment.status === "unpaid" ? "font-semibold text-warn" : "text-muted"}`}>{r.status === "void" ? "Void" : r.payment.status === "unpaid" ? "Unpaid" : paidFromName(r.payment)}</span></span>
            </button></li>))}
          {!restocks.rows.length && !unpaidL.length ? <li className="p-8 text-center text-muted">{restocks.loading ? "Loading…" : "No restocks in these dates."}</li> : null}
        </ul>
      )}

      {item ? <ItemSheet p={(products.find((x) => x.id === item.id) as P) ?? item} edit={edit} sold={sold[item.id] ?? 0} onClose={() => setItem(null)} onRestock={() => { setRs({ ex: null, pre: item.id }); setItem(null); }} /> : null}
      {rs ? <RestockSheet ex={rs.ex} preId={rs.pre} onClose={() => setRs(null)} /> : null}
      {rv ? <RestockView r={rv} edit={edit} onClose={() => setRv(null)} onEdit={() => { setRs({ ex: rv }); setRv(null); }} /> : null}
    </div>
  );
}

function ItemSheet({ p, edit, sold, onClose, onRestock }: { p: P; edit: boolean; sold: number; onClose: () => void; onRestock: () => void }) {
  const tenant = useLive((s) => s.tenant);
  const mv = useLiveQuery<{ type: string; qtyChange: number; qtyAfter: number; reason?: string | null; createdAt?: { toMillis(): number } | null }>(tenant ? query(col(tenant, "stockMovements"), where("productId", "==", p.id), orderBy("createdAt", "desc"), limit(40)) : null, [tenant, p.id]);
  const [adj, setAdj] = useState<"spoilage" | "correction" | null>(null);
  const [n, setN] = useState(""), [why, setWhy] = useState(""), [err, setErr] = useState("");
  const s = stockStatus(p), m = marginPct(p), consigned = useLive((x) => !!x.consign[p.id]?.active);
  function save() {
    const v = parseInt(n, 10);
    if (adj === "spoilage" && !(v >= 1)) return setErr("Quantity must be at least 1.");
    if (adj === "correction" && !(v >= 0)) return setErr("Enter the counted quantity (0 or more).");
    if (!why.trim()) return setErr("Enter a reason.");
    try { adjustStock(p, adj!, v, why.trim()); toast("Stock updated"); setAdj(null); setN(""); setWhy(""); } catch (e) { setErr((e as Error).message); }
  }
  if (adj) return (
    <Sheet open onClose={() => setAdj(null)} title="Adjust stock" footer={<Button className="w-full" onClick={save}>Save adjustment</Button>}>
      <div className="grid gap-3">
        <Segmented label="What happened" value={adj} onChange={(v) => { setAdj(v); setErr(""); }} options={[["spoilage", "Spoilage or loss"], ["correction", "Counted"]]} />
        <Field label={adj === "spoilage" ? "Quantity lost" : "Quantity counted"} inputMode="numeric" value={n} onChange={(e) => setN(e.target.value)} hint={`${p.name} has ${p.stockQty ?? 0} on hand now.`} />
        <Field label="Reason" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Broken, expired, recount" />
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
  return (
    <Sheet open onClose={onClose} title={p.name} footer={!edit ? null : consigned ? <p className="w-full text-center text-[14px] text-muted">Managed in Consignment.</p> : <div className="grid grid-cols-2 gap-2"><Button variant="tinted" onClick={() => setAdj("spoilage")}>Adjust</Button><Button onClick={onRestock}>Restock</Button></div>}>
      <div className="grid grid-cols-3 gap-2">
        {[["On hand", String(p.stockQty ?? 0), ST[s]![0]], ["Last cost", p.lastCost != null ? peso(p.lastCost) : "—", p.lastSupplier ?? ""], ["Margin", m != null ? `${m}%` : "—", `Sold ${sold} in 30 days`]].map(([k, v, x]) => (
          <div key={k} className="rounded-[var(--radius-card)] bg-bg p-3"><div className="text-[13px] text-muted">{k}</div><div className="num text-[20px] font-semibold">{v}</div><div className="truncate text-[12px] text-muted">{x}</div></div>))}
      </div>
      <h3 className="mb-2 mt-5 text-[15px] font-semibold">Stock history</h3>
      <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-border text-[14px]">
        {mv.rows.map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-3.5 py-2.5">
            <span className="min-w-0 flex-1"><span className="block font-medium">{MV[x.type] ?? x.type}</span><span className="block truncate text-[12px] text-muted">{ts(x.createdAt)}{x.reason ? `, ${x.reason}` : ""}</span></span>
            <span className={`num font-semibold ${x.qtyChange < 0 ? "text-danger" : "text-accent"}`}>{x.qtyChange > 0 ? "+" : ""}{x.qtyChange}</span>
            <span className="num w-12 text-right text-muted">{x.qtyAfter}</span>
          </li>))}
        {!mv.rows.length ? <li className="p-4 text-center text-muted">{mv.loading ? "Loading…" : "No stock changes yet."}</li> : null}
      </ul>
    </Sheet>
  );
}

function RestockView({ r, edit, onClose, onEdit }: { r: Restock; edit: boolean; onClose: () => void; onEdit: () => void }) {
  const [paying, setPaying] = useState(false), [src, setSrc] = useState<PayFrom | "">(""), [ref, setRef] = useState("");
  const [voiding, setVoiding] = useState(false), [why, setWhy] = useState("");
  const live = r.status !== "void";
  if (paying) return (
    <Sheet open onClose={() => setPaying(false)} title={`Pay ${peso(r.total)}`} footer={<Button className="w-full" disabled={!src} onClick={() => { try { payRestock(r, src as PayFrom, ref); toast("Restock marked as paid"); onClose(); } catch (e) { toast((e as Error).message, "error"); } }}>Mark as paid</Button>}>
      <SourcePicker v={src} set={setSrc} />
      {needsRef(src) ? <Field className="mt-3" label="Reference no. (optional)" value={ref} onChange={(e) => setRef(e.target.value)} /> : null}
    </Sheet>
  );
  if (voiding) return (
    <Sheet open onClose={() => setVoiding(false)} title="Void restock" footer={<Button variant="danger" className="w-full" disabled={!why.trim()} onClick={() => { void voidRestock(r, why.trim()); toast("Restock voided"); onClose(); }}>Void restock</Button>}>
      <p className="mb-3 text-[15px] text-muted">{r.items.map((i) => `${i.qty} ${i.name}`).join(", ")} will be taken back out of stock.</p>
      <Field label="Reason" value={why} onChange={(e) => setWhy(e.target.value)} />
    </Sheet>
  );
  return (
    <Sheet open onClose={onClose} title={r.supplier ?? "Restock"} footer={edit && live ? <div className="grid gap-2">
      {r.payment.status === "unpaid" ? <Button className="w-full" onClick={() => setPaying(true)}>Record payment</Button> : null}
      <div className="grid grid-cols-2 gap-2"><Button variant="tinted" onClick={onEdit}>Edit</Button><Button variant="plain" className="!text-danger" onClick={() => setVoiding(true)}>Void</Button></div>
    </div> : null}>
      <p className="mb-3 text-[15px] text-muted">{r.date}{r.refNo ? `, ${r.refType ?? ""} ${r.refNo}` : ""}{r.status === "void" ? `, voided: ${r.voidReason ?? ""}` : ""}</p>
      <ul className="divide-y divide-line rounded-[var(--radius-card)] border border-border text-[15px]">
        {r.items.map((i) => <li key={i.productId} className="flex justify-between gap-3 px-3.5 py-2.5"><span>{i.qty} × {i.name} <span className="text-muted">at {peso(i.unitCost)}</span></span><span className="num">{peso(i.qty * i.unitCost)}</span></li>)}
        {r.charges.map((c, k) => <li key={k} className="flex justify-between px-3.5 py-2.5"><span className="text-muted">{c.label}</span><span className="num">{peso(c.amount)}</span></li>)}
        <li className="flex justify-between px-3.5 py-2.5 font-semibold"><span>Total</span><span className="num">{peso(r.total)}</span></li>
      </ul>
      <p className="mt-3 text-[15px]">{r.payment.status === "paid" ? `Paid from ${paidFromName(r.payment)}${r.payment.refNo ? `, ref ${r.payment.refNo}` : ""}${r.payment.paidByName ? `, by ${r.payment.paidByName}` : ""}` : <span className="font-semibold text-warn">Not paid yet</span>}</p>
      {r.note ? <p className="mt-1 text-[15px] text-muted">{r.note}</p> : null}
    </Sheet>
  );
}
