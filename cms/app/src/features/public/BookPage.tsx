import { useEffect, useMemo, useState, type InputHTMLAttributes } from "react";
import { useParams } from "react-router";
import { collection, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, where, writeBatch } from "firebase/firestore";
import { autoAcceptAt, blockedFor, contactError, onlineCoachingDocs, type CoachPublic, courtStates, gcashRefOk, hourLabel, hoursOf, isCourtRentalName, isFree, MAX_ONLINE_HOURS, onlineBookingDocs, peso, runsOf, runText, SCHEDULE0, slotIds, type BookingMediaId, type BookingPage, type MenuItem, type Schedule } from "@pm/shared";
import { FullScreenMessage, Icon } from "@pm/ui";
import { db } from "@/firebase/init";
import { API_BASE } from "@/env";
import { BookLook } from "./BookLook";
import { CourtMap } from "./CourtMap";
import { BookCoaching, coachingCourt, type CoachingPkg } from "./BookCoaching";

interface Pub { venueName?: string; gcashQrUrl?: string | null; gcashName?: string | null; gcashNumber?: string | null; courtCount?: number; bookingNote?: string | null; schedule?: Partial<Schedule>; bookingPage?: Partial<BookingPage> }
const DEMO = import.meta.env.MODE === "demo";
const ymd = (d: Date) => d.toLocaleDateString("en-CA");
const short = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });
const nice = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "long", month: "long", day: "numeric" });

/** Public court booking (no sign-in): sends a request the venue approves (V1 book.html contract: pending courtBookings + busy/). */
export function BookPage() {
  const { tenant = "" } = useParams();
  const c = (n: string) => collection(db, "companies", tenant, n);
  const [pub, setPub] = useState<Pub | null | "err" | "none">(null);
  const [mode, setMode] = useState<"single" | "multi">("single");
  const [cells, setCells] = useState<Set<string>>(new Set());
  const [price, setPrice] = useState<number | null>(null);
  const [d, setD] = useState(ymd(new Date()));
  const [taken, setBusy] = useState<Set<string> | null>(null);
  const [own, setOwn] = useState<string[]>([]); // the request just sent, so its own court-hours don't show as taken
  const busy = useMemo(() => taken && new Set([...taken].filter((id) => !own.includes(id))), [taken, own]);
  const [media, setMedia] = useState<Partial<Record<BookingMediaId, string>>>({});
  const [hrs, setHrs] = useState(1);
  const [pick, setPick] = useState<{ hour: number; court: number } | null>(null);
  const [f, setF] = useState({ name: "", phone: "", email: "", note: "", pay: "venue" as "venue" | "gcash", ref: "" });
  const [step, setStep] = useState<"pick" | "details" | "pay" | "done">("pick");
  const [agreed, setAgreed] = useState<string[]>([]);
  const [agreedHours, setAgreedHours] = useState(0);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState("");
  // coaching: packages that need a coach, bookable coaches (coachPublic), and the pick
  const [kind, setKind] = useState<"rental" | "coaching">("rental");
  const [pkgs, setPkgs] = useState<CoachingPkg[]>([]);
  const [coaches, setCoaches] = useState<(CoachPublic & { id: string })[]>([]);
  const [cp, setCp] = useState<{ pkgId: string | null; hour: number | null; coachId: string | null }>({ pkgId: null, hour: null, coachId: null });
  const [agreedTotal, setAgreedTotal] = useState<number | null>(null);
  const [agreedAuto, setAgreedAuto] = useState(false);

  useEffect(() => { if (DEMO) { setPub({ venueName: location.search.includes("shot") ? "Riverside Pickleball" : "PKL Pickleball", courtCount: 3, gcashName: "Sample Venue", gcashNumber: "0917 000 0000", schedule: { once: [{ date: ymd(new Date(Date.now() + 864e5)), from: 16, to: 20, label: "Open Play", courts: [] }] } }); return; }
    return onSnapshot(doc(c("settings"), "public"), (s) => setPub(s.exists() ? (s.data() as Pub) : s.metadata.fromCache ? null : "none"), () => setPub("err")); }, [tenant]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (DEMO) { setPrice(50000); setPkgs([{ id: "pc", name: "Private lesson", price: 100000, hours: 1, coachFee: 50000 }, { id: "sp", name: "Duo lesson", price: 130000, hours: 1, coachFee: 80000 }]); return; }
    void getDocs(c("products")).then((s) => {
      const L = s.docs.map((x) => ({ ...(x.data() as MenuItem), id: x.id })).filter((p) => p.active !== false && p.available !== false);
      setPrice(L.filter((p) => isCourtRentalName(p.name)).sort((a, b) => a.price - b.price)[0]?.price ?? null);
      // a coaching package without a coach fee isn't bookable yet
      setPkgs(L.filter((p) => p.type === "package" && p.needsCoach && p.coachFee != null).map((p) => ({ id: p.id, name: p.name, price: p.price, coachFee: p.coachFee ?? 0, hours: (p.components ?? []).filter((k) => isCourtRentalName(k.name)).reduce((n, k) => n + (k.qty || 1), 0) })).filter((p) => p.hours > 0 && p.hours <= 4).sort((a, b) => a.price - b.price));
    }).catch(() => {});
  }, [tenant]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (DEMO) { const S = (days: number[], from: number, to: number, autoAccept: boolean) => ({ id: `${from}`, name: null, days, ranges: [{ from, to }], autoAccept, start: "2026-01-01", end: null, color: "#15803d", exceptions: {} });
      setCoaches([{ id: "m", name: "Coach Migs", intro: "Beginners and dinking drills", bookable: true, color: "#15803d", series: [S([1, 2, 3, 4, 5], 7, 11, true), S([6, 0], 14, 18, false)] },
        { id: "r", name: "Coach Ria", intro: "Competitive play and footwork", bookable: true, color: "#7c3aed", series: [S([1, 2, 3, 4, 5, 6], 15, 21, false)] }]); return; }
    return onSnapshot(c("coachPublic"), (s) => setCoaches(s.docs.map((x) => ({ ...(x.data() as CoachPublic), id: x.id })).filter((k) => k.bookable && k.series?.length)), () => setCoaches([]));
  }, [tenant]); // eslint-disable-line react-hooks/exhaustive-deps
  const coachingOn = pkgs.length > 0 && coaches.length > 0;
  useEffect(() => { setBusy(null); setPick(null); setCells(new Set()); setCp((x) => ({ ...x, hour: null, coachId: null })); if (DEMO) { setBusy(new Set([...slotIds(d, 9, 1, 2), ...slotIds(d, 13, 3, 1)])); return; } return onSnapshot(query(c("busy"), where("date", "==", d)), (s) => setBusy(new Set(s.docs.map((x) => x.id))), () => setBusy(new Set())); }, [tenant, d]); // eslint-disable-line react-hooks/exhaustive-deps
  const page = typeof pub === "object" && pub ? pub.bookingPage : undefined, mediaKey = JSON.stringify(page?.media ?? {});
  // a missing or blocked image just leaves the default look
  useEffect(() => {
    let on = true;
    void Promise.all((Object.keys(JSON.parse(mediaKey)) as BookingMediaId[]).map((id) => getDoc(doc(c("bookingMedia"), id)).then((s) => [id, s.data()?.url as string | undefined], () => [id, undefined])))
      .then((L) => { if (on) setMedia(Object.fromEntries(L.filter((x) => x[1]))); });
    return () => { on = false; };
  }, [tenant, mediaKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { document.title = typeof pub === "object" && pub?.venueName ? `Book a court, ${pub.venueName}` : "Book a court"; }, [pub]);

  const S: Schedule = { ...SCHEDULE0, ...(typeof pub === "object" && pub ? pub.schedule : {}) };
  const nC = typeof pub === "object" && pub ? Math.max(1, pub.courtCount || 4) : 4, C = Array.from({ length: nC }, (_, i) => i + 1);
  const now = new Date(), today = ymd(now);
  const freeCourts = useMemo(() => (h: number) => !busy ? [] : C.filter((court) => isFree({ sch: S, taken: busy, override: false, date: d, hour: h, court, hours: hrs }) && !blockedFor(S, d, h, hrs, court)), [busy, d, hrs, S, C]);
  const openAt = (court: number, h: number) => !!busy && isFree({ sch: S, taken: busy, override: false, date: d, hour: h, court, hours: 1 });
  const times = hoursOf(S).filter((h) => d !== today || h > now.getHours());

  if (pub === null) return <FullScreenMessage icon="calendar_month" title="Loading…" />;
  if (pub === "err") return <FullScreenMessage icon="cloud_off" title="Can't open the booking page">Check your connection and try again.</FullScreenMessage>;
  if (pub === "none") return <FullScreenMessage icon="link_off" title="Booking page not found">Check the link with the venue. Online booking may not be set up yet.</FullScreenMessage>;
  // slots taken by someone else while choosing drop out of the request
  const chosen = new Set([...cells].filter((k) => { const [court, h] = k.split(":").map(Number) as [number, number]; return openAt(court, h); }));
  const runs = mode === "multi" ? runsOf(chosen) : pick && freeCourts(pick.hour).includes(pick.court) ? [{ ...pick, hours: hrs }] : [];
  const total = runs.reduce((n, r) => n + r.hours, 0), full = chosen.size >= MAX_ONLINE_HOURS;
  const toggle = (k: string) => { const n = new Set(chosen); if (n.has(k)) n.delete(k); else if (!full) n.add(k); setCells(n); setErr(""); };
  // Pay via GCash needs a total to show and somewhere to send it
  const canOnline = (!!price || kind === "coaching") && !!(pub.gcashQrUrl || pub.gcashNumber), online = canOnline && f.pay === "gcash";
  const venue = pub.venueName || "Court booking";

  const coaching = kind === "coaching" && coachingOn;
  const cPkg = pkgs.find((p) => p.id === cp.pkgId) ?? null, cCoach = coaches.find((k) => k.id === cp.coachId) ?? null;
  const cCourt = coaching && cPkg && cp.hour != null && busy ? coachingCourt(S, busy, d, cp.hour, cPkg.hours, nC) : null;
  const cTotal = cPkg && cCoach ? cPkg.price : null;
  const single = mode === "single", timed = single && pick && pick.hour >= S.open;
  const states = !busy ? C.map((court) => ({ court, state: "taken" as const, label: "" })) : courtStates({ sch: S, taken: busy, date: d, courts: nC, hours: times, pick: timed ? { ...pick, hours: hrs } : null, cells: single ? undefined : chosen });
  const live = !busy ? "Checking free courts…" : timed ? `${short(d)}, ${hourLabel(pick.hour)} to ${hourLabel(pick.hour + hrs)}: ${freeCourts(pick.hour).length} of ${nC} courts free` : `${short(d)}: hours still free on each court`;

  function go(to: typeof step) { setErr(""); setStep(to); requestAnimationFrame(() => { const el = document.querySelector(".bk-card"); if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" }); document.querySelector<HTMLElement>(".bk-card h2")?.focus({ preventScroll: true }); }); }
  function next() {
    if (coaching) {
      if (!cPkg || cp.hour == null || !cCoach) return setErr(!cPkg ? "Pick a lesson first." : cp.hour == null ? "Pick a start time." : "Pick a coach.");
      if (cCourt == null) return setErr("That time was just taken. Pick another time.");
      setAgreed([`${cPkg.name} with ${cCoach.name}, ${hourLabel(cp.hour)} to ${hourLabel(cp.hour + cPkg.hours)}, Court ${cCourt}`]); setAgreedHours(cPkg.hours); setAgreedTotal(cTotal);
      setAgreedAuto(autoAcceptAt(cCoach.series.map((x) => ({ ...x, coachId: cCoach.id })), d, cp.hour, cPkg.hours)); return go("details");
    }
    if (!runs.length) return setErr("Pick a time first."); setAgreed(runs.map(runText)); setAgreedHours(total); setAgreedTotal(price ? price * total : null); go("details");
  }
  function resize(n: number) { setHrs(n); setErr(""); }
  function toPay() { const e = contactError(f); if (e) setErr(e); else go("pay"); }
  async function send() {
    const bad = contactError(f); if (bad) { setErr(bad); return setStep("details"); }
    if (online && !gcashRefOk(f.ref)) return setErr("Enter the full reference number from your GCash receipt, or choose Pay at venue.");
    // coaching checks its own pick (lesson, time, coach, court) in sendCoaching
    if (coaching) return void sendCoaching();
    if (!runs.length || runs.length !== agreed.length || runs.some((r, i) => runText(r) !== agreed[i])) { setErr("Some of those times were just taken. Check your times again."); return setStep("pick"); }
    setSending(true); setErr(""); setOwn(runs.flatMap((r) => slotIds(d, r.hour, r.court, r.hours)));
    const b = writeBatch(db);
    onlineBookingDocs({ date: d, runs, price, contact: f, gcashRef: online ? f.ref : null }).forEach((x) => {
      b.set(doc(c("courtBookings"), x.id), { ...x.booking, createdAt: serverTimestamp() });
      b.set(doc(c("busy"), x.id), x.busy);
    });
    try { if (!DEMO) await b.commit(); go("done"); }
    catch { setOwn([]); setErr("That time was just taken, or online booking is off. Pick another time."); setStep("pick"); setPick(null); setCells(new Set()); }
    setSending(false);
  }

  async function sendCoaching() {
    if (!cPkg || !cCoach || cp.hour == null || cCourt == null || cTotal == null) { setErr("That time was just taken. Pick another time."); return setStep("pick"); }
    const r = onlineCoachingDocs({ date: d, hour: cp.hour, hours: cPkg.hours, court: cCourt, coachId: cCoach.id, coachName: cCoach.name, product: cPkg.name, productId: cPkg.id, price: cTotal, coachFee: cPkg.coachFee, contact: f, gcashRef: online ? f.ref : null, auto: agreedAuto });
    setSending(true); setErr(""); setOwn([...r.slots.map((x) => x.id), ...r.coachBusy.map((x) => x.id)]);
    const b = writeBatch(db);
    r.slots.forEach((x) => { b.set(doc(c("courtBookings"), x.id), { ...x.booking, createdAt: serverTimestamp() }); b.set(doc(c("busy"), x.id), x.busy); });
    r.coachBusy.forEach((x) => b.set(doc(c("busy"), x.id), x.data));
    b.set(doc(c("coachBookings"), r.group), { ...r.coachCopy, createdAt: serverTimestamp() });
    try {
      if (!DEMO) await b.commit();
      // best effort: tell the coach's phone a request is waiting (nothing to do when the coach confirms automatically)
      if (!DEMO && !agreedAuto) void fetch(`${API_BASE}/coach/notify`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tenant, group: r.group }) }).catch(() => {});
      go("done");
    }
    catch { setOwn([]); setErr("That time or coach was just taken, or online booking is off. Pick another time."); setStep("pick"); setCp((x) => ({ ...x, hour: null, coachId: null })); }
    setSending(false);
  }

  const steps = <ol className="bk-steps">{["Time", "Details", "Payment"].map((n, i) => { const at = ["pick", "details", "pay"].indexOf(step); return <li key={n} className={i <= at ? "on" : ""} aria-current={i === at ? "step" : undefined}>{i + 1}. {n}</li>; })}</ol>;
  const alert = err ? <p role="alert" className="bk-err">{err}</p> : null;
  // what was agreed, not the live pick: it must not shrink while the customer types
  const summary = <div className="bk-sum"><b>{nice(d)}</b><ul>{agreed.map((x) => <li key={x}>{x}</li>)}</ul>{agreedTotal ? <p><b className="num">{peso(agreedTotal)}</b>{coaching ? ` for ${agreedHours} hour${agreedHours > 1 ? "s" : ""} with your coach, court included` : ` for ${agreedHours} court-hour${agreedHours > 1 ? "s" : ""}`}</p> : null}</div>;
  const back = (to: typeof step) => <button className="bk-ghost" onClick={() => go(to)}>Back</button>;
  return (
    <BookLook page={page} venue={venue} media={media} live={live} wide={step === "pick" && !single}
      map={<CourtMap n={nC} states={states} onPick={step === "pick" && timed ? (court) => setPick({ ...pick, court }) : undefined} />}>
      {step === "done" ? (<>
        <h2 tabIndex={-1}>{coaching ? (agreedAuto ? `You're booked with ${cCoach?.name ?? "your coach"}` : "Request sent") : "Booking request sent"}</h2>
        <p className="bk-sub">{coaching ? `${agreedAuto ? "" : `${cCoach?.name ?? "Your coach"} will confirm. `}${online ? `${venue} verifies your GCash payment and texts ${f.phone}.` : `${venue} texts ${f.phone} to confirm.`}` : online ? `Your court is held while ${venue} verifies your GCash payment. They will confirm by text to ${f.phone}.` : `${venue} will confirm by text to ${f.phone}.`}</p>
        {summary}
        <div className="bk-end"><button className="bk-cta" onClick={() => { setOwn([]); setPick(null); setCells(new Set()); setCp({ pkgId: cp.pkgId, hour: null, coachId: null }); setF({ ...f, note: "", ref: "" }); go("pick"); }}>Book another time</button></div>
      </>) : step === "pick" ? (<>
        {steps}
        <h2 tabIndex={-1}>Choose a time</h2>
        {price || pub.bookingNote ? <p className="bk-sub">{price && !coaching ? `${peso(price)} per court, per hour. ` : ""}{pub.bookingNote}</p> : null}
        {coachingOn ? <div className="bk-seg" role="group" aria-label="What to book">{([["rental", "Court rental"], ["coaching", "Coaching"]] as const).map(([k, n]) => <button key={k} aria-pressed={kind === k} onClick={() => { setKind(k); setErr(""); }}>{n}</button>)}</div> : null}
        {!coaching ? <div className="bk-seg" role="group" aria-label="Booking type">{([["single", "Single booking"], ["multi", "Multiple"]] as const).map(([k, n]) => <button key={k} aria-pressed={mode === k} onClick={() => { setMode(k); setErr(""); }}>{n}</button>)}</div> : null}
        <div className="bk-dates" role="group" aria-label="Date">
          {Array.from({ length: 30 }, (_, i) => { const t = new Date(); t.setDate(t.getDate() + i); const k = ymd(t);
            return <button key={k} aria-pressed={k === d} onClick={() => { setD(k); setErr(""); }}><span>{i ? t.toLocaleDateString("en-PH", { weekday: "short" }) : "Today"}</span><b className="num">{t.getDate()}</b><span>{t.toLocaleDateString("en-PH", { month: "short" })}</span></button>; })}
        </div>
        {coaching ? <BookCoaching pkgs={pkgs} coaches={coaches} sch={S} courts={nC} date={d} times={times} taken={busy}
          pkgId={cp.pkgId} setPkg={(id) => { setCp({ pkgId: id, hour: null, coachId: null }); setErr(""); }} hour={cp.hour} setHour={(h) => { setCp({ ...cp, hour: h, coachId: null }); setErr(""); }}
          coachId={cp.coachId} setCoach={(id) => { setCp({ ...cp, coachId: id }); setErr(""); }} />
        : !single ? (<>
          <p className="bk-lab">Tap every court and hour you want, up to {MAX_ONLINE_HOURS}</p>
          {!busy ? <p className="bk-sub">Checking free courts…</p> : !times.length ? <p className="bk-sub">No more times today. Pick another date.</p> : (
            <div className="bk-grid"><table style={{ minWidth: nC > 4 ? 54 + nC * 74 : 290 }}>
              <thead><tr><th />{C.map((n) => <th key={n} scope="col">Court {n}</th>)}</tr></thead>
              <tbody>{times.map((h) => <tr key={h}><th scope="row" className="num">{hourLabel(h)}</th>{C.map((n) => { const k = `${n}:${h}`, on = chosen.has(k), open = openAt(n, h), bl = open ? null : blockedFor(S, d, h, 1, n);
                return <td key={n}><button disabled={!open || (full && !on)} aria-pressed={on} title={bl ?? undefined} aria-label={`Court ${n} at ${hourLabel(h)}, ${on ? "selected" : open ? "free" : bl ?? "taken"}`} onClick={() => toggle(k)}>{on ? "Selected" : open ? "Free" : bl ?? "Taken"}</button></td>; })}</tr>)}</tbody>
            </table></div>)}
        </>) : (<>
          <div className="bk-row"><span>How long</span><span className="bk-step">
            <button aria-label="Shorter" disabled={hrs < 2} onClick={() => resize(hrs - 1)}><Icon name="remove" /></button><b className="num">{hrs} hr{hrs > 1 ? "s" : ""}</b><button aria-label="Longer" disabled={hrs > 3} onClick={() => resize(hrs + 1)}><Icon name="add" /></button></span></div>
          <p className="bk-lab">Start time, {nice(d)}</p>
          {!busy ? <p className="bk-sub">Checking free courts…</p> : !times.length ? <p className="bk-sub">No more times today. Pick another date.</p> : (
            <div className="bk-times">{times.map((h) => { const n = freeCourts(h).length, mine = runs.length > 0 && !!pick && h >= pick.hour && h < pick.hour + hrs;
              return <button key={h} className={mine ? "in" : ""} disabled={!n} aria-pressed={pick?.hour === h} onClick={() => { const fc = freeCourts(h); setPick({ hour: h, court: pick && fc.includes(pick.court) ? pick.court : fc[0]! }); setErr(""); }}><b className="num">{hourLabel(h)}</b><small>{mine ? "Yours" : n ? `${n} free` : "Full"}</small></button>; })}</div>)}
          {pick && freeCourts(pick.hour).length ? (<>
            <p className="bk-lab">Court</p>
            <div className="bk-chips">{freeCourts(pick.hour).map((n) => <button key={n} aria-pressed={pick.court === n} onClick={() => setPick({ ...pick, court: n })}>Court {n}</button>)}</div>
          </>) : null}
        </>)}
        {alert}
        <div className="bk-end">
          {coaching ? (cCoach && cPkg && cp.hour != null ? <p>{cPkg.name} with {cCoach.name}, {hourLabel(cp.hour)}{cCourt ? `, Court ${cCourt}` : ""}</p> : null)
            : runs.length ? <p>{runs.map(runText).join(" · ")}{!single && full ? ". That is the most for one request." : ""}</p> : null}
          <button className="bk-cta" onClick={next}>Enter details{coaching ? (cTotal ? `, ${peso(cTotal)}` : "") : total && price ? `, ${peso(price * total)}` : ""}</button>
        </div>
      </>) : step === "details" ? (<>
        {steps}
        <h2 tabIndex={-1}>Your details</h2>
        <p className="bk-sub">The venue texts you to confirm.</p>
        {summary}
        <Line label="Your name" value={f.name} autoComplete="name" maxLength={99} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Line label="Mobile number" value={f.phone} inputMode="tel" autoComplete="tel" maxLength={19} placeholder="0917 123 4567" onChange={(e) => setF({ ...f, phone: e.target.value })} />
        <Line label="Email" optional value={f.email} inputMode="email" autoComplete="email" maxLength={119} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <Line label="Note" optional value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        {alert}
        <div className="bk-end"><div className="bk-foot">{back("pick")}<button className="bk-cta" onClick={toPay}>Choose payment</button></div></div>
      </>) : (<>
        {steps}
        <h2 tabIndex={-1}>Payment</h2>
        {summary}
        <p className="bk-lab">Payment option</p>
        <div className="bk-pay" role="radiogroup" aria-label="Payment option">
          {([...(canOnline ? [["gcash", "Pay via GCash"]] : []), ["venue", "Pay at venue"]] as [typeof f.pay, string][]).map(([k, n]) => <button key={k} role="radio" aria-checked={(k === "gcash") === online} onClick={() => { setF({ ...f, pay: k }); setErr(""); }}>{n}</button>)}
        </div>
        {online ? (<>
          {pub.gcashQrUrl ? <img src={pub.gcashQrUrl} alt="GCash QR code" className="mx-auto mt-4 w-52 rounded-xl border border-border" /> : null}
          <dl className="mt-4 text-[15px]">
            {pub.gcashName ? <div className="bk-row"><dt>GCash account</dt><dd className="text-right">{pub.gcashName}</dd></div> : null}
            {pub.gcashNumber ? <div className="bk-row"><dt>GCash number</dt><dd className="flex items-center gap-1"><span className="num select-all whitespace-nowrap">{pub.gcashNumber}</span><CopyButton text={pub.gcashNumber} /></dd></div> : null}
          </dl>
          <p className="bk-sub">Send exactly {peso(agreedTotal ?? 0)}, then enter the reference number from your GCash receipt.</p>
          <Line label="Reference number" value={f.ref} inputMode="numeric" autoComplete="off" maxLength={40} onChange={(e) => { setF({ ...f, ref: e.target.value }); setErr(""); }} />
        </>) : <p className="bk-sub">{agreedTotal ? `Pay ${peso(agreedTotal)} at the front desk when you arrive.` : "Pay at the front desk when you arrive."}</p>}
        {alert}
        <div className="bk-end"><div className="bk-foot">{back("details")}<button className="bk-cta" disabled={sending} onClick={() => void send()}>{sending ? "Sending…" : "Send booking request"}</button></div><p className="fine">{coaching ? (agreedAuto ? `Your coach's hours confirm automatically. ${online ? `${venue} verifies your GCash payment.` : ""}` : "Your time is held until your coach answers.") : online ? `Your court is held while ${venue} verifies your GCash payment.` : `Your booking is confirmed once ${venue} approves it.`}</p></div>
      </>)}
    </BookLook>
  );
}

function Line({ label, optional, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; optional?: boolean }) {
  return <label className="bk-f"><span>{label} {optional ? <em>(optional)</em> : null}</span><input {...p} /></label>;
}
function CopyButton({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  return <button aria-label="Copy GCash number" onClick={() => { void navigator.clipboard?.writeText(text.replace(/\s/g, "")).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); }).catch(() => {}); }} className="bk-linkbtn">{ok ? "Copied" : "Copy"}</button>;
}