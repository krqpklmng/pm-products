import { useEffect, useMemo, useRef } from "react";
import { blockAt, blockedAll, blockedFor, hourLabel, hoursOf, isFree, runsOf, todayISO } from "@pm/shared";
import { useBK, isMgr, loadDay, nCourts, takenSets } from "@/data/bookings";

/** `picked`: every hour tapped when several may be chosen; `hour` is then the first one. */
export interface Pick { date: string; hour: number | null; court: number | null; picked?: number[] }
/** "8 AM–10 AM, 1 PM–2 PM" */
export const hoursText = (picked: number[]) => runsOf(new Set(picked.map((h) => `0:${h}`))).map((r) => `${hourLabel(r.hour)}–${hourLabel(r.hour + r.hours)}`).join(", ");
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Date, court and start-time picker for court time (V1 bkPicker). court 0 = Auto (coaching packages). */
export function CourtPicker({ v, set, hours, allowAuto, coachId, extraTaken = [], own = [], fixedHours, multi }: {
  v: Pick; set: (p: Pick) => void; hours: number; allowAuto?: boolean; coachId?: string | null; extraTaken?: string[]; own?: string[]; fixedHours?: boolean; multi?: boolean;
}) {
  const { schedule: S, days } = useBK();
  const loaded = !!days[v.date];
  useEffect(() => { void loadDay(v.date); }, [v.date]);
  const C = Array.from({ length: nCourts() }, (_, i) => i + 1), mgr = isMgr();
  const { taken, coach } = useMemo(() => takenSets(v.date, extraTaken, own), [days, v.date, extraTaken, own]); // eslint-disable-line react-hooks/exhaustive-deps
  const free = (h: number, c: number) => isFree({ sch: S, taken, coachTaken: coach, override: mgr, date: v.date, hour: h, court: c, hours, coachId });
  const auto = (h: number) => C.find((c) => free(h, c));
  const hOff = (h: number) => !loaded || h + hours - 1 > S.close - 1 || (!mgr && !!(v.court ? blockedFor(S, v.date, h, hours, v.court) : blockedAll(S, v.date, h, hours, C.length))) || (v.court ? !free(h, v.court) : v.court === 0 ? !auto(h) : false);
  const picked = multi ? v.picked ?? [] : v.hour == null ? [] : [v.hour];
  const cOff = (c: number) => picked.some((h) => !free(h, c));
  const tap = (h: number) => {
    if (!multi) return set({ ...v, hour: h });
    const next = (picked.includes(h) ? picked.filter((x) => x !== h) : [...picked, h]).sort((a, b) => a - b);
    set({ ...v, hour: next[0] ?? null, picked: next });
  };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dates = Array.from({ length: 30 }, (_, i) => { const d = new Date(today); d.setDate(d.getDate() + i); return d; });
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { strip.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView({ inline: "center", block: "nearest" }); }, []);
  const blocks = [...new Set(hoursOf(S).map((h) => blockAt(S, v.date, h)).filter(Boolean))];
  const span = (h: number) => (hours > 1 ? `${hourLabel(h)}–${hourLabel(h + hours)}` : hourLabel(h));
  const status = !loaded ? "Checking bookings…" : v.hour == null ? (v.court == null ? `Pick a court and ${multi ? "one or more hours" : "a start time"}` : `Pick ${multi ? "one or more hours" : "a start time"}`) : v.court == null ? "Pick a court"
    : `${v.court ? `Court ${v.court}` : `Court ${auto(v.hour) ?? "?"} (auto)`}, ${new Date(`${v.date}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" })}, ${multi ? `${hoursText(picked)} (${picked.length} hour${picked.length > 1 ? "s" : ""})` : span(v.hour)}`;
  const chip = (on: boolean, off = false, striped = false) => `min-h-11 shrink-0 rounded-[var(--radius-field)] px-3 text-[15px] transition ${on ? "bg-accent font-semibold text-white" : off ? "bg-fill text-muted line-through opacity-50" : striped ? "bg-[repeating-linear-gradient(135deg,var(--color-fill),var(--color-fill)_6px,#fff_6px,#fff_12px)] text-ink" : "bg-fill text-ink"}`;

  return (
    <div className="rounded-[var(--radius-card)] border border-border p-3.5">
      <div className="mb-2 text-[13px] font-semibold text-muted">{allowAuto ? "Session" : "Court rental"}{hours > 1 ? `, ${hours} hours` : ""}</div>
      <div ref={strip} role="group" aria-label="Date" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {dates.map((d, i) => { const k = ymd(d), on = k === v.date; return (
          <button key={k} type="button" aria-pressed={on} onClick={() => set({ ...v, date: k, hour: null, picked: [] })}
            className={`flex w-14 shrink-0 flex-col items-center rounded-[var(--radius-field)] py-1.5 ${on ? "bg-accent text-white" : "bg-fill"}`}>
            <small className="text-[11px] opacity-80">{i ? d.toLocaleDateString("en-PH", { weekday: "short" }) : "Today"}</small><b className="num text-[17px]">{d.getDate()}</b><small className="text-[11px] opacity-80">{d.toLocaleDateString("en-PH", { month: "short" })}</small>
          </button>); })}
      </div>
      <div className="mb-2 mt-3 text-[13px] font-semibold text-muted">Court</div>
      <div role="group" aria-label="Court" className="flex flex-wrap gap-2">
        {allowAuto ? <button type="button" aria-pressed={v.court === 0} onClick={() => set({ ...v, court: 0 })} className={chip(v.court === 0)}>Auto</button> : null}
        {C.map((c) => <button key={c} type="button" aria-pressed={v.court === c} disabled={cOff(c)} onClick={() => set({ ...v, court: c })} className={chip(v.court === c, cOff(c))}>Court {c}</button>)}
      </div>
      <div className="mb-2 mt-3 text-[13px] font-semibold text-muted">{multi ? "Hours, tap all you want to book" : "Start time"}</div>
      <div role="group" aria-label={multi ? "Hours" : "Start time"} className="flex flex-wrap gap-2">
        {hoursOf(S).map((h) => { const bl = v.court ? blockedFor(S, v.date, h, hours, v.court) : blockedAll(S, v.date, h, hours, C.length), off = hOff(h);
          return <button key={h} type="button" aria-pressed={picked.includes(h)} disabled={off && !(multi && picked.includes(h))} title={bl ?? undefined} onClick={() => tap(h)} className={chip(picked.includes(h), off, !!bl)}>{hourLabel(h)}</button>; })}
      </div>
      {blocks.length ? <p className="mt-2 text-[13px] text-muted">{mgr ? `Striped times are blocked (${blocks.join(", ")}). As a manager you can still book them.` : `Blocked: ${blocks.join(", ")}.`}</p> : null}
      <p className={`mt-3 rounded-[var(--radius-field)] px-3 py-2 text-[14px] font-medium ${v.hour != null && v.court != null ? "bg-accent-soft text-accent" : "bg-bg text-muted"}`}>{status}</p>
    </div>
  );
}
export const todayPick = (): Pick => ({ date: todayISO(), hour: null, court: null });
