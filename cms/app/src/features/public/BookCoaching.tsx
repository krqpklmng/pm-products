import { blockedFor, hourLabel, isFree, peso, type AvailSeries, type CoachPublic, type Schedule } from "@pm/shared";
import { coachChoices } from "@/features/bookings/coachChoices";

export interface CoachingPkg { id: string; name: string; price: number; hours: number }
export interface CoachingPick { pkg: CoachingPkg; hour: number; court: number; coachId: string; coachName: string; clientRate: number; auto: boolean }

/** Public coaching step: package, start time (a free court and a free coach), then the coach. */
export function BookCoaching({ pkgs, coaches, sch, courts, date, times, taken, pkgId, setPkg, hour, setHour, coachId, setCoach }: {
  pkgs: CoachingPkg[]; coaches: (CoachPublic & { id: string })[]; sch: Schedule; courts: number; date: string; times: number[]; taken: Set<string> | null;
  pkgId: string | null; setPkg: (id: string) => void; hour: number | null; setHour: (h: number) => void; coachId: string | null; setCoach: (id: string) => void;
}) {
  const pkg = pkgs.find((p) => p.id === pkgId) ?? null;
  const series: AvailSeries[] = coaches.flatMap((c) => c.series.map((s) => ({ ...s, coachId: c.id })));
  const profiles = coaches.map((c) => ({ id: c.id, name: c.name, clientRate: c.clientRate, payRate: 0, intro: c.intro, color: c.color, active: true, bookable: c.bookable }));
  const freeCourt = (h: number) => !pkg || !taken ? null : Array.from({ length: courts }, (_, i) => i + 1).find((court) => isFree({ sch, taken, override: false, date, hour: h, court, hours: pkg.hours }) && !blockedFor(sch, date, h, pkg.hours, court)) ?? null;
  const choicesAt = (h: number) => pkg && taken ? coachChoices({ coaches: profiles, series, takenCoach: taken, date, hour: h, hours: pkg.hours, manager: false }) : [];
  const freeAt = (h: number) => freeCourt(h) != null ? choicesAt(h).filter((c) => c.state === "free").length : 0;
  const list = hour != null ? choicesAt(hour) : [];
  return (<>
    <p className="bk-lab">Lesson</p>
    <div className="bk-chips">{pkgs.map((p) => <button key={p.id} aria-pressed={p.id === pkgId} onClick={() => setPkg(p.id)}>{p.name}, {p.hours} hr{p.hours > 1 ? "s" : ""}</button>)}</div>
    {pkg ? (<>
      <p className="bk-lab">Start time</p>
      {!taken ? <p className="bk-sub">Checking free coaches…</p> : !times.length ? <p className="bk-sub">No more times today. Pick another date.</p> : (
        <div className="bk-times">{times.map((h) => { const n = freeAt(h); return (
          <button key={h} className={hour === h ? "in" : ""} disabled={!n} aria-pressed={hour === h} onClick={() => setHour(h)}><b className="num">{hourLabel(h)}</b><small>{n ? `${n} coach${n > 1 ? "es" : ""}` : "Full"}</small></button>); })}</div>)}
      {hour != null && list.length ? (<>
        <p className="bk-lab">Pick a coach</p>
        <div className="space-y-2">{list.map(({ coach: c, state, next, pickable }) => (
          <button key={c.id} aria-pressed={coachId === c.id} disabled={!pickable} onClick={() => setCoach(c.id)}
            className={`flex w-full items-center gap-3 rounded-[14px] border bg-white p-3 text-left disabled:opacity-50 ${coachId === c.id ? "border-2 border-[var(--bk-brand)] p-[11px]" : "border-[var(--bk-line)]"}`}>
            <span className="grid size-10 shrink-0 place-items-center rounded-full font-semibold text-white" style={{ background: c.color }}>{c.name.replace(/^coach\s+/i, "").slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1"><b className="block truncate font-semibold">{c.name}</b>
              <span className="block truncate text-[13px] text-[var(--bk-muted)]">{state === "free" ? c.intro || "Free at this time" : next ? `Not free at ${hourLabel(hour)}. Next: ${next.date === date ? "" : `${new Date(`${next.date}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })} `}${hourLabel(next.hour)}` : `Not free at ${hourLabel(hour)}`}</span></span>
            <span className="num text-right font-semibold">{peso(c.clientRate)}<small className="block text-[12px] font-normal text-[var(--bk-muted)]">per hour</small></span>
          </button>))}</div>
      </>) : null}
    </>) : null}
  </>);
}

/** Court for a coaching pick: the lowest free court for the package hours. */
export function coachingCourt(sch: Schedule, taken: Set<string>, date: string, hour: number, hours: number, courts: number): number | null {
  for (let court = 1; court <= courts; court++) if (isFree({ sch, taken, override: false, date, hour, court, hours }) && !blockedFor(sch, date, hour, hours, court)) return court;
  return null;
}
