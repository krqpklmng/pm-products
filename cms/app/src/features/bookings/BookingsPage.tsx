import { useEffect, useMemo, useState } from "react";
import { query, where } from "firebase/firestore";
import { blockAt, bookingGroups, hourLabel, hoursOf, todayISO, waitText } from "@pm/shared";
import { Banner, Button, Icon, Segmented } from "@pm/ui";
import { useLive } from "@/data/live";
import { col } from "@/data/live";
import { isMgr, nCourts, startBookings, syncPublic, useBK, watchDay, type Slot } from "@/data/bookings";
import { useLiveQuery } from "@/data/useQuery";
import { useTabLevel } from "@/lib/useTab";
import { BookingSheet, dayText, ReserveSheet, ScheduleSheet, statusOf, toneOf, TurnedAwaySheet } from "./BookingSheets";

type View = "day" | "list" | "month";
const TONE: Record<string, string> = { paid: "border-accent bg-[#CFEBD9]", coach: "border-[#7C3AED] bg-[#E4DCFC]", pend: "border-[#2563EB] bg-[#D6E6FD]", res: "border-[#D97706] bg-[#FCE9BF]" };
const shift = (d: string, n: number) => { const t = new Date(`${d}T00:00`); t.setDate(t.getDate() + n); return t.toLocaleDateString("en-CA"); };
const VKEY = "pm.bkView";

/** Court Bookings: day grid, list and month (V1 Court Bookings tab). */
export function BookingsPage() {
  const tenant = useLive((s) => s.tenant), settings = useLive((s) => s.settings);
  const edit = useTabLevel("bk") === "edit", mgr = isMgr();
  const { schedule: S, days, pending, demo } = useBK();
  const [view, setView] = useState<View>(() => { try { return (localStorage.getItem(VKEY) as View) || "day"; } catch { return "day"; } });
  const [d, setD] = useState(todayISO());
  const [open, setOpen] = useState<Slot[] | null>(null);
  const [res, setRes] = useState<{ hour: number; court: number } | null | false>(false);
  const [sch, setSch] = useState(false), [away, setAway] = useState(false);
  useEffect(() => { if (tenant) { startBookings(tenant); } }, [tenant]);
  useEffect(() => { if (tenant) watchDay(d); }, [tenant, d]);
  useEffect(() => { syncPublic(); }, [S, settings]);
  const pick = (v: View) => { setView(v); try { localStorage.setItem(VKEY, v); } catch { /* private */ } };

  const C = Array.from({ length: nCourts() }, (_, i) => i + 1), H = hoursOf(S);
  const day = Object.values(days[d] ?? {});
  const at = Object.fromEntries(day.map((x) => [`${x.hour}_${x.court}`, x]));
  const groupOf = (x: Slot) => bookingGroups(day.filter((s) => (s.group ?? s.id) === (x.group ?? x.id)));
  const now = new Date(), isToday = d === todayISO();

  const month = d.slice(0, 7), mFrom = `${month}-01`, mTo = `${month}-31`;
  const [lf, setLf] = useState(todayISO()), [lt, setLt] = useState(shift(todayISO(), 13));
  const rq = view === "list" ? [lf, lt] : [mFrom, mTo];
  const range = useLiveQuery<Slot>(tenant && !demo && view !== "day" ? query(col(tenant, "courtBookings"), where("date", ">=", rq[0]), where("date", "<=", rq[1])) : null, [tenant, view, rq[0], rq[1]]);
  const rows = demo ? Object.values(days).flatMap((x) => Object.values(x)) : range.rows;
  const groups = useMemo(() => { const by: Record<string, Slot[]> = {}; rows.forEach((s) => (by[s.date] ??= []).push(s)); return Object.entries(by).sort().flatMap(([, L]) => bookingGroups(L)); }, [rows]);

  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented label="View" value={view} onChange={pick} options={[["day", "Day"], ["list", "List"], ["month", "Month"]]} />
        {view === "day" ? (
          <div className="flex items-center gap-1">
            <button aria-label="Previous day" onClick={() => setD(shift(d, -1))} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_left" /></button>
            <label className="relative min-w-[176px] text-center font-semibold">{dayText(d)}<input type="date" aria-label="Pick a date" value={d} onChange={(e) => e.target.value && setD(e.target.value)} className="absolute inset-0 opacity-0" /></label>
            <button aria-label="Next day" onClick={() => setD(shift(d, 1))} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_right" /></button>
            {!isToday ? <Button variant="plain" onClick={() => setD(todayISO())}>Today</Button> : null}
          </div>
        ) : view === "month" ? (
          <div className="flex items-center gap-1">
            <button aria-label="Previous month" onClick={() => setD(shift(mFrom, -1).slice(0, 7) + "-01")} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_left" /></button>
            <b className="min-w-[140px] text-center">{new Date(`${mFrom}T00:00`).toLocaleDateString("en-PH", { month: "long", year: "numeric" })}</b>
            <button aria-label="Next month" onClick={() => setD(shift(mTo.replace(/-31$/, "-28"), 5).slice(0, 7) + "-01")} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_right" /></button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <input type="date" aria-label="From" value={lf} onChange={(e) => e.target.value && setLf(e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" />
            <span className="text-muted">to</span>
            <input type="date" aria-label="To" value={lt} onChange={(e) => e.target.value && setLt(e.target.value < lf ? lf : e.target.value)} className="min-h-11 rounded-[var(--radius-field)] bg-fill px-3 outline-none" />
          </div>
        )}
        <span className="ml-auto flex flex-wrap justify-end gap-2">
          {mgr ? <Button variant="plain" onClick={() => setSch(true)}><Icon name="schedule" />Schedule</Button> : null}
          {edit && view === "day" ? <Button variant="plain" title="Log someone you turned away" onClick={() => setAway(true)}><Icon name="person_cancel" /><span className="whitespace-nowrap max-sm:sr-only">Turned away</span></Button> : null}
          {edit ? <Button onClick={() => setRes(null)}><Icon name="add" />Reserve</Button> : null}
        </span>
      </div>

      {pending.length ? (
        <div className="mb-4 rounded-[var(--radius-card)] border border-[#2563EB]/30 bg-[#EFF6FF] p-3">
          <p className="mb-2 px-1 text-[15px] font-semibold text-[#1D4ED8]">{pending.length} online request{pending.length > 1 ? "s" : ""} waiting</p>
          <div className="flex flex-wrap gap-2">{pending.slice(0, 8).map((L) => (
            <button key={L[0]!.id} onClick={() => setOpen(L)} className="min-h-11 rounded-full bg-white px-3.5 text-left text-[14px]">
              <b className="font-semibold">{L[0]!.customerName}</b> <span className="text-muted">{dayText(L[0]!.date).replace(/, \d{4}$/, "")}, {hourLabel(L[0]!.hour)}, Court {L[0]!.court}{L[0]!.payRef ? ", GCash to verify" : ""}{waitText(L[0]!.createdAt, Date.now()) ? `, ${waitText(L[0]!.createdAt, Date.now())}` : ""}</span>
            </button>))}
          </div>
        </div>
      ) : null}

      {view === "day" ? (
        <>
          <div className="overflow-x-auto rounded-[var(--radius-card)] border border-border">
            <table className="w-full min-w-[560px] table-fixed border-collapse text-[14px]">
              <thead><tr className="bg-bg"><th className="w-20" />{C.map((c) => <th key={c} className="h-11 font-semibold">Court {c}</th>)}</tr></thead>
              <tbody>{H.map((h) => (
                <tr key={h} className={`border-t border-line ${isToday && now.getHours() === h ? "bg-accent-soft/40" : ""}`}>
                  <td className="h-14 px-3 align-top pt-2 text-muted">{hourLabel(h)}</td>
                  {C.map((c) => {
                    const x = at[`${h}_${c}`];
                    if (x) {
                      const prev = at[`${h - 1}_${c}`]; if (prev && x.group && prev.group === x.group) return null;
                      let n = 1; while (at[`${h + n}_${c}`]?.group === x.group && x.group) n++;
                      return <td key={c} rowSpan={n} className={`relative p-0 ${n === 1 ? "h-[78px]" : ""}`}><button onClick={() => setOpen(groupOf(x)[0] ?? [x])} className={`absolute inset-1 flex flex-col overflow-hidden rounded-lg border border-l-4 px-2.5 py-1.5 text-left hover:brightness-[.97] ${TONE[toneOf(x)]}`}>
                        <b className="truncate font-semibold">{x.customerName ?? "Walk-in"}</b>
                        <small className="truncate text-[12px] text-ink/70">{x.kind === "coaching" ? [x.coachName, x.product].filter(Boolean).join(", ") || "Coaching" : x.product ?? "Court rental"}</small>
                        <small className="truncate text-[12px] text-ink/70">{hourLabel(h)}–{hourLabel(h + n)}, {statusOf(x)}</small></button></td>;
                    }
                    const bl = blockAt(S, d, h, c);
                    return <td key={c} className="p-1">{edit && (!bl || mgr) ? (
                      <button onClick={() => setRes({ hour: h, court: c })} aria-label={`Reserve Court ${c} at ${hourLabel(h)}${bl ? `, ${bl}` : ""}`}
                        className={`grid h-12 w-full place-items-center rounded-lg text-[13px] text-muted opacity-60 hover:bg-fill hover:opacity-100 ${bl ? "bg-[repeating-linear-gradient(135deg,var(--color-fill),var(--color-fill)_6px,#fff_6px,#fff_12px)] opacity-100" : ""}`}>{bl ?? "+"}</button>
                    ) : bl ? <div className="grid h-12 place-items-center rounded-lg bg-fill text-[13px] text-muted">{bl}</div> : null}</td>;
                  })}
                </tr>))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
            {[["paid", "Court rental"], ["coach", "Coaching"], ["pend", "Pending (online)"], ["res", "Reserved, unpaid"]].map(([k, n]) => <span key={k} className="flex items-center gap-1.5"><i className={`size-3 rounded-sm border-l-4 ${TONE[k!]}`} />{n}</span>)}
            <span>Tap an empty slot to reserve. Tap a booking to pay, move or cancel it.</span>
          </div>
        </>
      ) : view === "list" ? (
        <>
          <p className="mb-2 px-1 text-[14px] text-muted">{groups.length} booking{groups.length === 1 ? "" : "s"}, {groups.reduce((s, L) => s + L.length, 0)} court-hours</p>
          <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
            {groups.map((L) => { const x = L[0]!; return (
              <li key={x.id}><button onClick={() => setOpen(L)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg">
                <i className={`h-10 w-1 shrink-0 rounded-full border-l-4 ${TONE[toneOf(x)]}`} />
                <span className="min-w-0 flex-1"><b className="block truncate font-medium">{x.customerName ?? "Walk-in"}</b><span className="block truncate text-[13px] text-muted">{dayText(x.date)}, {hourLabel(x.hour)}–{hourLabel(L.at(-1)!.hour + 1)}, Court {x.court}</span></span>
                <span className="text-[13px] text-muted">{statusOf(x)}</span></button></li>); })}
            {!groups.length ? <li className="p-8 text-center text-muted">{range.loading && !demo ? "Loading…" : "No bookings in these dates."}</li> : null}
          </ul>
        </>
      ) : (
        <MonthGrid month={month} groups={groups} onPick={(k) => { setD(k); pick("day"); }} />
      )}

      {open ? <BookingSheet L={open} edit={edit} onClose={() => setOpen(null)} /> : null}
      {res !== false ? <ReserveSheet date={d} start={res ?? undefined} onClose={() => setRes(false)} /> : null}
      {sch ? <ScheduleSheet onClose={() => setSch(false)} /> : null}
      {away ? <TurnedAwaySheet date={d} onClose={() => setAway(false)} /> : null}
      {!edit ? <Banner icon="visibility">You can view bookings. Ask an admin to let you reserve or move them.</Banner> : null}
    </div>
  );
}

function MonthGrid({ month, groups, onPick }: { month: string; groups: Slot[][]; onPick: (d: string) => void }) {
  const first = new Date(`${month}-01T00:00`), lead = first.getDay(), n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), today = todayISO();
  const by: Record<string, Slot[][]> = {}; groups.forEach((L) => (by[L[0]!.date] ??= []).push(L));
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => <div key={w} className="pb-1 text-center text-[13px] font-semibold text-muted">{w}</div>)}
      {Array.from({ length: lead }, (_, i) => <div key={`x${i}`} />)}
      {Array.from({ length: n }, (_, i) => { const k = `${month}-${String(i + 1).padStart(2, "0")}`, g = by[k] ?? [], hrs = g.reduce((s, L) => s + L.length, 0);
        return <button key={k} onClick={() => onPick(k)} aria-label={`${dayText(k)}: ${g.length} bookings`} className={`flex min-h-20 flex-col rounded-[var(--radius-field)] border p-2 text-left hover:bg-bg ${k === today ? "border-accent" : "border-line"}`}>
          <b className={`num ${k === today ? "text-accent" : ""}`}>{i + 1}</b>
          {g.length ? <small className="mt-auto text-[12px] text-muted">{g.length} booking{g.length > 1 ? "s" : ""}, {hrs} hr{hrs > 1 ? "s" : ""}</small> : null}
          {g.some((L) => L[0]!.status === "pending") ? <small className="text-[12px] font-semibold text-[#2563EB]">Pending</small> : null}
        </button>; })}
    </div>
  );
}
