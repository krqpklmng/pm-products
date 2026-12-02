import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { BLOCK_REASONS, blockedFor, CANCEL_REASONS, guessReason, canNoShow, canUndoNoShow, daysIn, expandOnce, groupOnce, hourLabel, isCourtRentalName, isFree, isWholeDay, MAX_BLOCK_DAYS, isCoachOpen, autoAcceptAt, nextDates, payStage, peso, reusedBy, runsOf, searchAccounts, todayISO, waitText, type Block, type BlockReason, type CartLine, type OnceRange, type Schedule } from "@pm/shared";
import { Banner, Button, Field, Icon, Segmented, Select, Sheet, toast } from "@pm/ui";
import { useLive } from "@/data/live";
import { approve, drop, findPayRef, isMgr, loadDay, logTurnedAway, markNoShow, move, undoNoShow, nCourts, requestOf, reserve, saveSchedule, takenSets, useBK, verifyPayment, type Slot } from "@/data/bookings";
import { useTabLevel } from "@/lib/useTab";
import { coachSeriesOf } from "@/data/coachAvail";
import { coachingCharge } from "@/data/coachBookingsPure";
import { useCart } from "@/features/pos/cartStore";
import { CourtPicker, type Pick } from "./CourtPicker";

export const dayText = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
export const statusOf = (x: Slot) => (payStage(x) === "toVerify" ? "GCash to verify" : payStage(x) === "verified" ? "GCash verified" : x.status === "pending" ? "Pending approval" : x.status === "reserved" ? "Reserved, unpaid" : x.status === "charged" ? "Charged" : "Paid");
export const toneOf = (x: Slot) => (x.status === "pending" ? "pend" : x.status === "reserved" ? "res" : x.kind === "coaching" ? "coach" : "paid");

/** One booking (all its court-hours): approve, pay, move or cancel (V1 bkView). */
export function BookingSheet({ L, edit, onClose }: { L: Slot[]; edit: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const x = L[0]!, last = L.at(-1)!, res = x.status === "reserved", pend = x.status === "pending";
  const [moving, setMoving] = useState(false);
  const [dropping, setDropping] = useState<"cancelled" | "declined" | null>(null), [reason, setReason] = useState<string | null>(null);
  const [pk, setPk] = useState<Pick>({ date: x.date, hour: x.hour, court: x.court });
  const [err, setErr] = useState("");
  const toVerify = payStage(x) === "toVerify", verified = payStage(x) === "verified";
  const canSell = useTabLevel("pos") === "edit";
  const [reused, setReused] = useState<Slot[] | null | "err">(null); // null = still checking
  const refOf = toVerify ? x.payRef! : "", ids0 = L.map((s) => s.id).join();
  useEffect(() => {
    if (!refOf) return;
    let on = true;
    findPayRef(refOf).then((f) => { if (on) setReused(reusedBy(L, f)); }, () => { if (on) setReused("err"); });
    return () => { on = false; };
  }, [refOf, ids0]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = Array.isArray(reused) ? [...new Map(reused.map((s) => [s.group ?? s.id, s])).values()] : [];
  function verify() {
    if (others.length && !window.confirm(`Reference ${x.payRef} was already used by ${others[0]!.customerName ?? "another customer"}. Verify this booking anyway?`)) return;
    if (!canSell) { verifyPayment(L); toast("GCash verified. Ask a cashier to record it with Pay in POS."); return onClose(); }
    // checked before verifying, so a verified payment always reaches Take payment
    const cart = loadCart();
    if (cart.items.length) return toast("The POS has an unfinished order. Finish or clear it, then verify.", "error");
    const lines: CartLine[] = [];
    for (const g of requestOf(L)) { const some = linesOf(g); if (!some) return; lines.push(...some); }
    verifyPayment(L);
    cart.addRaw(lines, x.customerName, x.customerId, { ref: x.payRef!, total: x.payTotal ?? null, verified: true });
    onClose(); nav("/pos/pos", { state: { takePayment: true } });
  }
  const ns = x.noShow ?? null, nsAt = ns ? tsDate(ns.at) : null, canMark = !ns && canNoShow(x, new Date()), canUndo = !!nsAt && canUndoNoShow(nsAt, new Date());
  const byHour = L.length > 1 && L.some((s, i) => i && (s.hour !== L[i - 1]!.hour + 1 || s.court !== x.court));

  /** POS lines of one booking, or null (with a message) when the menu has nothing to charge it to. */
  function linesOf(g: Slot[]): CartLine[] | null {
    const { products } = useLive.getState(), y = g[0]!, ids = g.map((s) => s.id);
    const dt = new Date(`${y.date}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }), rid = () => crypto.randomUUID().slice(0, 8);
    if (y.kind === "coaching") {
      const p = products.find((q) => q.id === (y.packageId ?? y.productId));
      if (!p) { toast("This booking's coaching package is no longer on the menu. Add the items in the POS yourself.", "error"); return null; }
      const c = useLive.getState().coaches.find((k) => k.id === y.coachId), ch = coachingCharge(y, p, c, g.length);
      const coach = c ? { id: c.id, name: c.name, hours: g.length, fee: ch.fee } : undefined;
      return [{ lineId: rid(), productId: p.id, name: p.name, categoryId: p.categoryId, unitPrice: ch.unitPrice, qty: 1, modifiers: [], track: false, ...(coach ? { coach } : {}), pkg: (p.components ?? []).map(({ productId, name, categoryId, qty, price, track }) => ({ productId, name, categoryId, qty, price, track })),
        note: `Court ${y.court}, ${dt}, ${hourLabel(y.hour)}–${hourLabel(g.at(-1)!.hour + 1)} (reserved)`, booking: { id: y.group ?? y.id, date: y.date, hour: y.hour, hours: g.length, court: y.court, kind: "coaching", coachId: y.coachId ?? null, coachStatus: y.coachStatus, slots: ids } }];
    }
    const p = products.find((q) => q.id === y.productId && isCourtRentalName(q.name)) ?? products.filter((q) => isCourtRentalName(q.name)).sort((a, b) => a.price - b.price)[0];
    if (!p) { toast('Create a product with "Court Rental" in its name in Settings > Menu first.', "error"); return null; }
    return g.map((s) => ({ lineId: rid(), productId: p.id, name: p.name, categoryId: p.categoryId, unitPrice: p.price, qty: 1, modifiers: [], track: !!p.trackStock,
      note: `Court ${s.court}, ${dt}, ${hourLabel(s.hour)} (reserved)`, booking: { id: y.group ?? y.id, date: s.date, hour: s.hour, hours: 1, court: s.court, kind: "rental" as const, slots: [s.id] } }));
  }
  /** The POS may not have opened yet: load its saved order first, or opening it would replace the new lines. */
  function loadCart() {
    const { tenant } = useLive.getState();
    if (tenant) useCart.getState().load(tenant);
    return useCart.getState();
  }
  function pay() {
    const cart = loadCart(), ids = L.map((s) => s.id);
    if (cart.items.some((l) => l.booking?.slots.some((i) => ids.includes(i)))) { onClose(); return nav("/pos"); }
    const lines = linesOf(L);
    if (!lines) return;
    cart.addRaw(lines, x.customerName, x.customerId, x.payRef ? { ref: x.payRef, total: x.payTotal ?? null, verified } : null);
    onClose(); nav("/pos");
  }
  async function doMove() {
    if (pk.hour == null || !pk.court) return setErr("Pick a court and a start time.");
    await loadDay(pk.date);
    const { taken, coach } = takenSets(pk.date, [], L.map((s) => s.id)), S = useBK.getState().schedule;
    if (!isFree({ sch: S, taken, coachTaken: coach, override: isMgr(), date: pk.date, hour: pk.hour, court: pk.court, hours: L.length, coachId: x.coachId })) return setErr("That time is no longer free. Pick another.");
    const bl = blockedFor(S, pk.date, pk.hour, L.length, pk.court);
    if (bl && !window.confirm(`${bl} is scheduled at this time. Move anyway?`)) return;
    const series = x.coachId ? await coachSeriesOf(x.coachId) : [];
    if (x.coachId && !isCoachOpen(series, pk.date, pk.hour, L.length)) {
      const nm = x.coachName ?? "The coach";
      if (!isMgr()) return setErr(`${nm} isn't available at this time. Pick another time.`);
      if (!window.confirm(`${nm} isn't available at this time. Move anyway?`)) return;
    }
    move(L, { date: pk.date, hour: pk.hour, court: pk.court }, series); toast(x.coachId && !autoAcceptAt(series, pk.date, pk.hour, L.length) && (pk.date !== x.date || pk.hour !== x.hour) ? "Booking moved. The coach confirms the new time." : "Booking moved"); onClose();
  }

  if (moving) return (
    <Sheet open onClose={onClose} title={`Move ${x.customerName ?? "walk-in"} booking`} footer={<Button className="w-full" onClick={() => void doMove()}>Move booking</Button>}>
      <CourtPicker v={pk} set={(p) => { setPk(p); setErr(""); }} hours={L.length} own={L.map((s) => s.id)} coachId={x.coachId} fixedHours />
      {err ? <p role="alert" className="mt-2 text-sm text-danger">{err}</p> : null}
    </Sheet>
  );
  if (dropping) {
    const dec = dropping === "declined", who = x.customerName ?? "this";
    return (
      <Sheet open onClose={() => setDropping(null)} title={dec ? `Decline ${who}'s booking?` : `Cancel ${who}'s reservation?`}
        footer={<><Button variant="plain" onClick={() => setDropping(null)}>Keep it</Button><Button variant="danger" onClick={() => { drop(L, dropping, reason); toast(dec ? "Booking declined" : "Reservation cancelled"); onClose(); }}>{dec ? "Decline booking" : "Cancel reservation"}</Button></>}>
        <div className="space-y-4">
          <p className="text-muted">The slot becomes free.{x.payRef ? (dec ? " If they did pay by GCash, return it yourself." : " They paid by GCash, so return it yourself.") : ""}</p>
          <div>
            <p className="mb-2 text-sm font-medium text-muted">Reason (optional)</p>
            <div className="flex flex-wrap gap-2">{CANCEL_REASONS.map((r) => <button key={r} aria-pressed={reason === r} onClick={() => setReason(reason === r ? null : r)}
              className={`min-h-11 rounded-full px-4 text-[15px] font-medium ${reason === r ? "bg-ink text-white" : "bg-fill"}`}>{r}</button>)}</div>
          </div>
        </div>
      </Sheet>
    );
  }
  const Row = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex min-h-11 items-center justify-between gap-3 px-3.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>;
  return (
    <Sheet open onClose={onClose} title={x.customerName ?? "Walk-in"}
      footer={edit ? <div className="grid w-full gap-2">
        {toVerify ? <Button className="w-full" disabled={reused === null} onClick={verify}>{canSell ? "Verify and take payment" : "Verify GCash payment"}</Button> : pend ? <Button className="w-full" onClick={() => { approve(L); toast("Booking approved"); onClose(); }}>Approve</Button> : null}
        {res ? <Button className="w-full" onClick={pay}>Pay in POS</Button> : null}
        {canMark ? <Button variant="tinted" className="w-full" onClick={() => { markNoShow(L); toast("Marked as a no-show"); onClose(); }}><Icon name="person_off" />Mark as no-show</Button> : null}
        {canUndo ? <Button variant="tinted" className="w-full" onClick={() => { undoNoShow(L); toast("No-show undone"); onClose(); }}><Icon name="undo" />Undo no-show</Button> : null}
        {ns ? null : <Button variant="tinted" className="w-full" onClick={() => setMoving(true)}><Icon name="edit_calendar" />Move to another time or court</Button>}
        {pend ? <Button variant="plain" className="w-full !text-danger" onClick={() => { setReason(null); setDropping("declined"); }}>Decline</Button> : null}
        {/* a no-show stays a no-show: cancelling it would record a late cancellation instead */}
        {res && !ns ? <Button variant="plain" className="w-full !text-danger" onClick={() => { setReason(null); setDropping("cancelled"); }}>Cancel reservation</Button> : null}
      </div> : null}>
      <p className="mb-3 text-[15px] text-muted">{x.kind === "coaching" ? "Coaching" : res || pend ? "Reservation" : "Court rental"}{x.source === "online" ? ", booked online" : ""}, <span className={pend ? "text-[#2563EB]" : res ? "text-warn" : "text-accent"}>{statusOf(x)}</span>{ns ? <span className="ml-2 rounded-full bg-danger px-2 py-0.5 text-[13px] font-semibold text-white">No-show</span> : null}</p>
      {others.length ? <div className="mb-3"><Banner kind="warn" icon="warning">Same reference as {others.map((s) => `${s.customerName ?? "Walk-in"}, ${dayText(s.date)}, Court ${s.court}`).join("; ")}. Check for a reused receipt.</Banner></div> : null}
      <dl className="divide-y divide-line rounded-[var(--radius-card)] border border-border text-[15px]">
        <Row k="Date" v={dayText(x.date)} />
        {byHour ? L.map((s) => <Row key={s.id} k={`Court ${s.court}`} v={`${hourLabel(s.hour)}–${hourLabel(s.hour + 1)}`} />) : <><Row k="Court" v={`Court ${x.court}`} /><Row k="Time" v={`${hourLabel(x.hour)}–${hourLabel(last.hour + 1)}, ${L.length} hr${L.length > 1 ? "s" : ""}`} /></>}
        {x.product ? <Row k="Item" v={x.product} /> : null}
        {x.coachName ? <Row k="Coach" v={x.coachName} /> : x.coach ? <Row k="Options" v={x.coach} /> : null}
        {(x as { price?: number }).price ? <Row k="Price" v={peso((x as { price?: number }).price!)} /> : null}
        {x.source === "online" ? <Row k="Payment" v={x.payRef ? "Pay via GCash" : "Pay at venue"} /> : null}
        {x.payRef ? <Row k="Reference number" v={<span className="num select-all">{x.payRef}</span>} /> : null}
        {x.payRef && x.payTotal ? <Row k="Customer sent" v={`${peso(x.payTotal)}${L.length * ((x as { price?: number }).price ?? 0) < x.payTotal ? " (whole request)" : ""}`} /> : null}
        {pend && waitText(x.createdAt, Date.now()) ? <Row k="Waiting" v={waitText(x.createdAt, Date.now())} /> : null}
        {x.payVerifiedByName ? <Row k="Verified by" v={x.payVerifiedByName} /> : null}
        {x.phone ? <Row k="Mobile" v={<a className="text-link" href={`tel:${x.phone}`}>{x.phone}</a>} /> : null}
        {x.email ? <Row k="Email" v={<a className="text-link" href={`mailto:${x.email}`}>{x.email}</a>} /> : null}
        {x.orderNo ? <Row k="Order" v={`#${x.orderNo.split("-").pop()}`} /> : null}
        {x.note ? <Row k="Note" v={x.note} /> : null}
        {x.byName ? <Row k="Booked by" v={x.byName} /> : null}
        {ns?.byName ? <Row k="No-show marked by" v={ns.byName} /> : null}
      </dl>
      {toVerify ? (
        <div className="mt-3 grid gap-2">
          {reused === "err" ? <Banner kind="warn" icon="warning">Couldn't check if this reference was used before.</Banner> : null}
          <Banner icon="info">The court is held. Find this reference and amount in your GCash, then verify. Verifying covers every booking in the same request{canSell ? " and opens Take payment to record it" : ""}.</Banner>
        </div>
      ) : x.payRef && res ? <Banner icon="info">{verified ? "GCash verified but not recorded yet." : "Not recorded yet."} Use Pay in POS to add it to the shift.</Banner> : null}
    </Sheet>
  );
}

/** A Firestore Timestamp, the demo's {seconds}, or a pending serverTimestamp (treated as now). */
const tsDate = (t: unknown): Date => { const v = t as { toDate?: () => Date; seconds?: number } | null; return v?.toDate?.() ?? (v?.seconds ? new Date(v.seconds * 1000) : new Date()); };

/** Reserve court-hours now, pay later (V1 bkReserve). Tap cells, or a time to select every free court. */
export function ReserveSheet({ date: d0, start, onClose }: { date: string; start?: { hour: number; court: number }; onClose: () => void }) {
  const { schedule: S, days } = useBK();
  const customers = useLive((s) => s.customers);
  const [d, setD] = useState(d0);
  const [sel, setSel] = useState<Set<string>>(() => new Set(start ? [`${start.court}:${start.hour}`] : []));
  const [name, setName] = useState("");
  const [cid, setCid] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const C = Array.from({ length: nCourts() }, (_, i) => i + 1), H = Array.from({ length: S.close - S.open }, (_, i) => S.open + i);
  const { taken } = useMemo(() => takenSets(d), [days, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const ok = (c: number, h: number) => isFree({ sch: S, taken, override: isMgr(), date: d, hour: h, court: c, hours: 1 });
  const sug = useMemo(() => (cid ? [] : searchAccounts(customers, name, 4)), [cid, customers, name]);
  const runs = runsOf(sel);
  async function go() {
    if (!runs.length) return setErr("Pick at least one court-hour.");
    await loadDay(d);
    const t = takenSets(d).taken, bad = runs.find((r) => !isFree({ sch: S, taken: t, override: isMgr(), date: d, hour: r.hour, court: r.court, hours: r.hours }));
    if (bad) return setErr(`Court ${bad.court} at ${hourLabel(bad.hour)} is no longer free.`);
    const bl = runs.map((r) => blockedFor(S, d, r.hour, r.hours, r.court)).find(Boolean);
    if (bl && !window.confirm(`${bl} is scheduled at some of these times. Reserve anyway?`)) return;
    reserve(d, runs, name, note, cid ?? customers.find((c) => c.name.toLowerCase() === name.trim().toLowerCase())?.id ?? null);
    toast(`Reserved ${sel.size} court-hour${sel.size > 1 ? "s" : ""}`); onClose();
  }
  return (
    <Sheet open onClose={onClose} title="Reserve courts" footer={<Button className="w-full" disabled={!sel.size} onClick={() => void go()}>Reserve {sel.size ? `${sel.size} court-hour${sel.size > 1 ? "s" : ""}` : ""}</Button>}>
      <div className="grid gap-3">
        <Field label="Date" type="date" value={d} onChange={(e) => { if (e.target.value) { setD(e.target.value); setSel(new Set()); void loadDay(e.target.value); } }} />
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-1 text-[14px]">
            <thead><tr><th className="w-16" />{C.map((c) => <th key={c} className="font-medium text-muted">Court {c}</th>)}</tr></thead>
            <tbody>{H.map((h) => (
              <tr key={h}>
                <td><button className="min-h-10 w-full rounded-lg text-left text-muted hover:bg-fill" onClick={() => { const fr = C.filter((c) => ok(c, h)), all = fr.length && fr.every((c) => sel.has(`${c}:${h}`)); const n = new Set(sel); fr.forEach((c) => (all ? n.delete(`${c}:${h}`) : n.add(`${c}:${h}`))); setSel(n); }}>{hourLabel(h)}</button></td>
                {C.map((c) => { const k = `${c}:${h}`, on = sel.has(k), free = ok(c, h);
                  return <td key={c}><button aria-pressed={on} disabled={!free} aria-label={`Court ${c} at ${hourLabel(h)}`} onClick={() => { const n = new Set(sel); on ? n.delete(k) : n.add(k); setSel(n); setErr(""); }}
                    className={`grid min-h-10 w-full place-items-center rounded-lg ${on ? "bg-accent text-white" : free ? "bg-fill" : "bg-fill/50 text-muted line-through"}`}>{on ? <Icon name="check" size={18} /> : free ? "" : "Taken"}</button></td>; })}
              </tr>))}
            </tbody>
          </table>
        </div>
        {runs.length ? <p className="text-[14px] text-muted">{runs.map((r) => `Court ${r.court} ${hourLabel(r.hour)}–${hourLabel(r.hour + r.hours)}`).join(", ")}</p> : null}
        <Field label="Name (optional)" value={name} onChange={(e) => { setName(e.target.value); setCid(null); }} hint={cid ? "Linked to this account." : undefined} />
        {sug.length ? <div className="flex flex-wrap gap-2">{sug.map((c) => <button key={c.id} onClick={() => { setName(c.name); setCid(c.id); }} className="min-h-9 rounded-full bg-fill px-3 text-[14px]">{c.name}</button>)}</div> : null}
        <Field label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
      </div>
    </Sheet>
  );
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hourOpts = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** Booking hours and blocked times (settings/public.schedule). Managers only. */
export function ScheduleSheet({ onClose }: { onClose: () => void }) {
  const S0 = useBK((s) => s.schedule), today = todayISO();
  // weekly blocks always get an id, so a skipped date can point at one
  const [S, setS] = useState<Schedule>(() => { const x = structuredClone(S0); return { ...x, blocks: x.blocks.map((b) => ({ ...b, id: b.id ?? crypto.randomUUID().slice(0, 8) })) }; });
  const [once, setOnce] = useState<OnceRange[]>(() => groupOnce(S0.once));
  const C = Array.from({ length: nCourts() }, (_, i) => i + 1);
  const setB = (i: number, p: Partial<Block>) => setS({ ...S, blocks: S.blocks.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  const setO = (i: number, p: Partial<OnceRange>) => setOnce(once.map((b, j) => (j === i ? { ...b, ...p } : b)));
  const addSkip = (id: string, date: string) => { if (date && !S.skips.some((x) => x.date === date && x.blockId === id)) setS({ ...S, skips: [...S.skips, { date, blockId: id }] }); };
  const bad = S.close <= S.open ? "Closing time must be after opening time." : [...S.blocks, ...once].some((b) => b.to <= b.from) ? "Each block must end after it starts." : S.blocks.some((b) => !(b.days ?? []).length) ? "Pick at least one day for each weekly block."
    : once.some((b) => !b.date) ? "Pick a date for each event or closure." : once.some((b) => b.until < b.date) ? "The last day must be on or after the first day." : once.some((b) => daysIn(b.date, b.until) > MAX_BLOCK_DAYS) ? `An event can cover up to ${MAX_BLOCK_DAYS} days.` : "";
  function save() {
    const ids = new Set(S.blocks.map((b) => b.id));
    const why = <T extends { label?: string; reason?: BlockReason }>(b: T): T => ({ ...b, reason: b.reason ?? guessReason(b.label ?? "") });
    saveSchedule({ ...S, blocks: S.blocks.map(why), once: expandOnce(once.map(why), () => crypto.randomUUID().slice(0, 8)), skips: S.skips.filter((x) => !x.blockId || ids.has(x.blockId)) });
    toast("Schedule saved"); onClose();
  }
  const card = "grid gap-2 rounded-[var(--radius-card)] border border-border p-3", input = "min-h-11 min-w-0 rounded-[var(--radius-field)] bg-fill px-3 outline-none ring-accent focus:ring-2";
  const del = (label: string, on: () => void) => <button aria-label={label} title={label} onClick={on} className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="delete" /></button>;
  const allSkips = S.skips.filter((x) => !x.blockId && x.date >= today);
  return (
    <Sheet open onClose={onClose} title="Court schedule" footer={<Button className="w-full" disabled={!!bad} onClick={save}>Save schedule</Button>}>
      <div className="grid gap-6">
        <section><h3 className="mb-2 text-[15px] font-semibold">Booking hours</h3>
          <div className="flex items-center gap-2"><HourSelect label="Opens" v={S.open} on={(n) => setS({ ...S, open: n })} from={0} to={23} /><span className="text-muted">to</span><HourSelect label="Closes" v={S.close} on={(n) => setS({ ...S, close: n })} from={1} to={24} /></div>
        </section>

        <section><h3 className="mb-1 text-[15px] font-semibold">Every week</h3><p className="mb-2 text-[13px] text-muted">Times courts can't be booked, like Open Play or clinics.</p>
          <div className="grid gap-3">{S.blocks.map((b, i) => {
            const sk = S.skips.filter((x) => x.blockId === b.id && x.date >= today).sort((x, y) => x.date.localeCompare(y.date));
            const opts = nextDates(b.days ?? [], today, 26).filter((d) => !sk.some((x) => x.date === d));
            return (
              <div key={b.id} className={card}>
                <div className="flex gap-2"><input aria-label="Block name" value={b.label ?? ""} onChange={(e) => setB(i, { label: e.target.value })} placeholder="Open Play" className={`${input} flex-1`} />
                  {del("Remove block", () => setS({ ...S, blocks: S.blocks.filter((_, j) => j !== i) }))}</div>
                <div className="flex flex-wrap gap-1.5">{DAYS.map((n, k) => { const on = (b.days ?? []).includes(k); return <button key={n} aria-pressed={on} onClick={() => setB(i, { days: on ? b.days!.filter((x) => x !== k) : [...(b.days ?? []), k].sort() })} className={`min-h-10 min-w-11 rounded-full px-2.5 text-[13px] ${on ? "bg-accent text-white" : "bg-fill"}`}>{n}</button>; })}</div>
                <Hours b={b} open={S.open} close={S.close} on={(p) => setB(i, p)} />
                <Courts all={C} v={b.courts ?? []} on={(c) => setB(i, { courts: c })} />
                <Reason b={b} on={(r) => setB(i, { reason: r })} />
                {(b.days ?? []).length ? (
                  <div className="mt-1 border-t border-line pt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {sk.map((x) => <button key={x.date} aria-label={`Undo skip on ${dayText(x.date)}`} onClick={() => setS({ ...S, skips: S.skips.filter((y) => y !== x) })} className="inline-flex min-h-10 items-center gap-1 rounded-full bg-fill pl-3 pr-2 text-[13px]">No {b.label || "block"} {dayText(x.date)}<Icon name="close" size={16} /></button>)}
                      <select aria-label={`Skip a date of ${b.label || "this block"}`} value="" onChange={(e) => addSkip(b.id!, e.target.value)} className="min-h-10 rounded-full bg-fill px-3 text-[13px] outline-none ring-accent focus:ring-2">
                        <option value="">Skip a date…</option>{opts.map((d) => <option key={d} value={d}>{dayText(d)}</option>)}
                      </select>
                    </div>
                  </div>) : null}
              </div>);
          })}
            <Button variant="tinted" onClick={() => setS({ ...S, blocks: [...S.blocks, { id: crypto.randomUUID().slice(0, 8), label: "", days: [], from: 16, to: 20, courts: [] }] })}><Icon name="add" />Add weekly block</Button>
            {allSkips.map((x) => <button key={x.date} aria-label={`Undo skip on ${dayText(x.date)}`} onClick={() => setS({ ...S, skips: S.skips.filter((y) => y !== x) })} className="inline-flex min-h-10 items-center gap-1 justify-self-start rounded-full bg-fill pl-3 pr-2 text-[13px]">No weekly blocks {dayText(x.date)}<Icon name="close" size={16} /></button>)}
          </div>
        </section>

        <section><h3 className="mb-1 text-[15px] font-semibold">Events and closures</h3><p className="mb-2 text-[13px] text-muted">One day or several days in a row, like a tournament or maintenance.</p>
          <div className="grid gap-3">{once.map((b, i) => (
            <div key={i} className={card}>
              <div className="flex gap-2"><input aria-label="Event name" value={b.label ?? ""} onChange={(e) => setO(i, { label: e.target.value })} placeholder="Tournament" className={`${input} flex-1`} />
                {del("Remove event", () => setOnce(once.filter((_, j) => j !== i)))}</div>
              <div className="grid grid-cols-2 gap-2">
                <label className="min-w-0 text-[13px] text-muted">First day<input type="date" value={b.date} onChange={(e) => setO(i, { date: e.target.value, until: !b.until || b.until === b.date || b.until < e.target.value ? e.target.value : b.until })} className={`${input} mt-1 block w-full text-[16px] text-ink`} /></label>
                <label className="min-w-0 text-[13px] text-muted">Last day<input type="date" value={b.until} min={b.date || undefined} onChange={(e) => setO(i, { until: e.target.value || b.date })} className={`${input} mt-1 block w-full text-[16px] text-ink`} /></label>
              </div>
              {daysIn(b.date, b.until) > 1 ? <p className="text-[13px] text-muted">{daysIn(b.date, b.until)} days, same hours each day</p> : null}
              <Hours b={b} open={S.open} close={S.close} on={(p) => setO(i, p)} />
              <Courts all={C} v={b.courts ?? []} on={(c) => setO(i, { courts: c })} />
              <Reason b={b} on={(r) => setO(i, { reason: r })} />
            </div>))}
            <Button variant="tinted" onClick={() => setOnce([...once, { date: "", until: "", label: "", from: 0, to: 24, courts: [] }])}><Icon name="add" />Add event or closure</Button>
          </div>
        </section>
        {bad ? <Banner kind="warn" icon="error">{bad}</Banner> : null}
        <p className="text-[13px] text-muted">Changes apply to new bookings. Existing bookings stay.</p>
      </div>
    </Sheet>
  );
}

/** Why the courts are closed. Until one is picked, it follows the name ("Rain delay" reads as Rain). */
function Reason({ b, on }: { b: { label?: string; reason?: BlockReason }; on: (r: BlockReason) => void }) {
  const v = b.reason ?? guessReason(b.label ?? "");
  return (
    <div role="radiogroup" aria-label="Reason" className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[13px] text-muted">Reason</span>
      {BLOCK_REASONS.map(([k, l]) => <button key={k} role="radio" aria-checked={v === k} onClick={() => on(k)} className={`min-h-10 rounded-full px-3 text-[13px] ${v === k ? "bg-ink text-white" : "bg-fill"}`}>{l}</button>)}
    </div>
  );
}

function HourSelect({ v, on, from, to, label }: { v: number; on: (n: number) => void; from: number; to: number; label: string }) {
  return (
    <select aria-label={label} value={v} onChange={(e) => on(+e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-2.5 outline-none ring-accent focus:ring-2">
      {hourOpts(from, to).map((h) => <option key={h} value={h}>{h === 24 ? "12 AM (midnight)" : hourLabel(h)}</option>)}
    </select>
  );
}
/** Whole day is stored as 0 to 24, so it still covers everything if booking hours change later. */
function Hours({ b, open, close, on }: { b: { from: number; to: number }; open: number; close: number; on: (p: { from: number; to: number }) => void }) {
  const whole = isWholeDay(b);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button aria-pressed={whole} onClick={() => on(whole ? { from: open, to: close } : { from: 0, to: 24 })} className={`min-h-11 rounded-full px-3.5 text-[14px] ${whole ? "bg-accent text-white" : "bg-fill"}`}>Whole day</button>
      {whole ? null : <><HourSelect label="From" v={b.from} on={(n) => on({ from: n, to: b.to })} from={0} to={23} /><span className="text-muted">to</span><HourSelect label="To" v={b.to} on={(n) => on({ from: b.from, to: n })} from={1} to={24} /></>}
    </div>
  );
}
function Courts({ all, v, on }: { all: number[]; v: number[]; on: (c: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <button onClick={() => on([])} aria-pressed={!v.length} className={`min-h-10 rounded-full px-3 text-[13px] ${!v.length ? "bg-ink text-white" : "bg-fill"}`}>All courts</button>
      {all.map((c) => <button key={c} aria-label={`Court ${c}`} aria-pressed={v.includes(c)} onClick={() => on(v.includes(c) ? v.filter((x) => x !== c) : [...v, c].sort())} className={`min-h-10 min-w-10 rounded-full px-3 text-[13px] ${v.includes(c) ? "bg-ink text-white" : "bg-fill"}`}>{c}</button>)}
    </div>
  );
}

/** Someone asked for court time you couldn't give. Logged so Analytics can show demand you missed. */
export function TurnedAwaySheet({ date: d0, onClose }: { date: string; onClose: () => void }) {
  const S = useBK((s) => s.schedule), max = Math.min(4, nCourts());
  const H = Array.from({ length: S.close - S.open }, (_, i) => S.open + i), now = new Date().getHours();
  const [d, setD] = useState(d0), [h, setH] = useState(() => (H.includes(now) ? now : H[0] ?? 8)), [n, setN] = useState(1), [name, setName] = useState(""), [src, setSrc] = useState<"walk-in" | "phone">("walk-in");
  const save = () => { logTurnedAway({ date: d, hour: h, courts: n, name: name || null, source: src }); toast("Logged. It shows in Analytics as demand you couldn't serve."); onClose(); };
  return (
    <Sheet open onClose={onClose} title="Log turned away" footer={<Button className="w-full" onClick={save}>Log turned away</Button>}>
      <div className="grid gap-4">
        <p className="text-muted">Someone wanted to play but no court was free.</p>
        <Field label="Date" type="date" value={d} onChange={(e) => e.target.value && setD(e.target.value)} />
        <Select label="Start time" value={h} onChange={(e) => setH(Number(e.target.value))}>{H.map((x) => <option key={x} value={x}>{hourLabel(x)}</option>)}</Select>
        <div>
          <p className="mb-2 text-sm font-medium text-muted">Courts wanted</p>
          <div className="flex items-center gap-3">
            <Button variant="tinted" aria-label="Fewer courts" disabled={n <= 1} onClick={() => setN(n - 1)}><Icon name="remove" /></Button>
            <span className="num w-8 text-center text-lg font-semibold" aria-live="polite">{n}</span>
            <Button variant="tinted" aria-label="More courts" disabled={n >= max} onClick={() => setN(n + 1)}><Icon name="add" /></Button>
          </div>
        </div>
        <Field label="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <p className="mb-2 text-sm font-medium text-muted">How they asked</p>
          <Segmented label="How they asked" value={src} onChange={setSrc} options={[["walk-in", "Walk-in"], ["phone", "Phone"]]} />
        </div>
      </div>
    </Sheet>
  );
}
