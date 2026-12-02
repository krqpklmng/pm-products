import { coverageOf, lanesOf, minLabel, monthCells, overlapsOf, weekDates, type DutyRole, type RosterShift } from "@pm/shared";
import { Icon } from "@pm/ui";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
export const NO_ROLE = "#6b7280";
export const roleOf = (roles: DutyRole[], id: string | null) => roles.find((r) => r.id === id) ?? null;
export const longDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });

/** One shift as a coloured chip; dashed grey when it has no duty role, amber ring when it overlaps another of the same person. */
function Chip({ s, roles, overlap, onOpen }: { s: RosterShift; roles: DutyRole[]; overlap: boolean; onOpen?: () => void }) {
  const r = roleOf(roles, s.roleId), c = r?.color ?? NO_ROLE;
  const body = (<><b className="block text-[12.5px] leading-tight">{minLabel(s.from)} – {minLabel(s.to)}</b><span className="text-[12px] text-muted">{r?.name ?? "No role"}</span></>);
  const style = { borderLeft: `4px ${r ? "solid" : "dashed"} ${c}`, background: r ? `${c}1a` : "transparent", boxShadow: overlap ? "0 0 0 2px var(--color-warn)" : undefined };
  return onOpen
    ? <button onClick={onOpen} style={style} className="mb-1 block w-full rounded-lg px-2 py-1 text-left">{body}</button>
    : <div style={style} className="mb-1 rounded-lg px-2 py-1">{body}</div>;
}

export function WeekGrid({ anchor, shifts, roles, me, today, edit, onAdd, onOpen }: { anchor: string; shifts: RosterShift[]; roles: DutyRole[]; me: string | undefined; today: string; edit: boolean; onAdd: (date: string, personId: string) => void; onOpen: (s: RosterShift) => void }) {
  const days = weekDates(anchor);
  const people = [...new Map(shifts.map((s) => [s.personId, s.personName])).entries()].sort((a, b) => Number(b[0] === me) - Number(a[0] === me) || a[1].localeCompare(b[1]));
  if (!people.length) return <p className="py-10 text-center text-muted">No shifts this week.{edit ? " Tap Add shift to start." : ""}</p>;
  const duty = days.map((d) => new Set(shifts.filter((s) => s.date === d).map((s) => s.personId)).size);
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[760px] text-[13px]" style={{ gridTemplateColumns: "130px repeat(7, minmax(0, 1fr))" }}>
        <div />
        {days.map((d) => <div key={d} className={`py-2 text-center font-semibold ${d === today ? "text-accent" : "text-muted"}`}>{DAY[dow(d)]}<b className={`block text-base ${d === today ? "" : "text-ink"}`}>{+d.slice(8)}</b></div>)}
        {people.map(([pid, name]) => (
          <div key={pid} className="contents">
            <div className="border-t border-line p-2 font-semibold">{name}{pid === me ? <span className="ml-1 text-[12px] font-normal text-accent">You</span> : null}</div>
            {days.map((d) => {
              const mine = shifts.filter((s) => s.personId === pid && s.date === d).sort((a, b) => a.from - b.from);
              return (
                <div key={d} className="group min-h-[64px] border-l border-t border-line p-1.5">
                  {mine.map((s) => <Chip key={s.id} s={s} roles={roles} overlap={overlapsOf(shifts, s).length > 0} onOpen={edit ? () => onOpen(s) : undefined} />)}
                  {!mine.length ? <span className="text-[12px] text-muted/50">Off</span> : null}
                  {edit ? <button aria-label={`Add shift for ${name} on ${longDate(d)}`} onClick={() => onAdd(d, pid)} className="mt-0.5 block text-[12px] text-muted opacity-0 focus:opacity-100 group-hover:opacity-100"><Icon name="add" size={16} /></button> : null}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="border-t border-line px-2 py-3 text-[13px] text-muted">On duty each day: {duty.join(" · ")}</p>
    </div>
  );
}

export function MonthGrid({ month, shifts, roles, today, onDay }: { month: string; shifts: RosterShift[]; roles: DutyRole[]; today: string; onDay: (d: string) => void }) {
  return (
    <div className="grid grid-cols-7 text-[12px]">
      {DAY.map((d) => <span key={d} className="py-2 text-center font-semibold text-muted">{d}</span>)}
      {monthCells(month).map((d, i) => {
        if (!d) return <span key={`b${i}`} className="border-t border-line bg-fill/40" />;
        const on = shifts.filter((s) => s.date === d).sort((a, b) => a.from - b.from), names = [...new Map(on.map((s) => [s.personId, s])).values()];
        return (
          <button key={d} onClick={() => onDay(d)} aria-label={`${longDate(d)}, ${names.length} on duty`} className="min-h-[92px] border-l border-t border-line p-1.5 text-left hover:bg-fill/50">
            <b className={`mb-1 grid size-6 place-items-center rounded-full text-[13px] ${d === today ? "bg-accent text-white" : ""}`}>{+d.slice(8)}</b>
            {names.slice(0, 3).map((s) => <span key={s.personId} className="mb-0.5 flex items-center gap-1 truncate"><i className="size-2 shrink-0 rounded-sm" style={{ background: roleOf(roles, s.roleId)?.color ?? NO_ROLE }} />{s.personName}</span>)}
            {names.length > 3 ? <span className="text-muted">+{names.length - 3} more</span> : null}
          </button>
        );
      })}
    </div>
  );
}

const hourTag = (h: number) => `${h % 12 || 12}${h % 24 < 12 ? "a" : "p"}`;

/** One day as a timeline: a coverage strip (people on duty per half hour, red = nobody) and a row per person; overlapping shifts of one person stack in lanes. */
export function DayGrid({ date, shifts, roles, me, hours, edit, onAdd, onOpen }: { date: string; shifts: RosterShift[]; roles: DutyRole[]; me: string | undefined; hours: { open: number; close: number }; edit: boolean; onAdd: (date: string, personId: string) => void; onOpen: (s: RosterShift) => void }) {
  const { open, close } = hours, span = (close - open) * 60, pct = (m: number) => `${((m - open * 60) / span) * 100}%`;
  const people = [...new Map(shifts.map((s) => [s.personId, s.personName])).entries()].sort((a, b) => Number(b[0] === me) - Number(a[0] === me) || a[1].localeCompare(b[1]));
  if (!people.length) return <p className="py-10 text-center text-muted">No shifts on this day.{edit ? " Tap Add shift to start." : ""}</p>;
  const cov = coverageOf(shifts, open, close);
  const clashes = people.filter(([pid]) => shifts.some((s) => s.personId === pid && overlapsOf(shifts, s).length)).map(([, n]) => n);
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[720px] text-[12px]" style={{ gridTemplateColumns: "120px 1fr" }}>
        <div />
        <div className="relative h-6 text-muted">{Array.from({ length: close - open + 1 }, (_, i) => i).filter((i) => i % 2 === 0).map((i) => <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(i / (close - open)) * 100}%` }}>{hourTag(open + i)}</span>)}</div>
        <div className="py-1.5 font-semibold text-muted">On duty</div>
        <div className="flex h-7 gap-px" role="img" aria-label={`People on duty: ${cov.join(", ")}`}>
          {cov.map((n, i) => <div key={i} title={`${minLabel(open * 60 + i * 30)}: ${n} on duty`} className={`grid flex-1 place-items-center rounded-sm text-[11px] font-semibold ${n ? "text-accent" : "bg-danger/10 text-danger"}`} style={n ? { background: `rgb(21 128 61 / ${Math.min(0.12 + n * 0.14, 0.7)})` } : undefined}>{n}</div>)}
        </div>
        {people.map(([pid, name]) => {
          const mine = shifts.filter((s) => s.personId === pid).sort((a, b) => a.from - b.from), lane = lanesOf(mine), lanes = Math.max(...lane) + 1;
          return (
            <div key={pid} className="contents">
              <div className="border-t border-line p-2 font-semibold">{name}{pid === me ? <span className="ml-1 text-[12px] font-normal text-accent">You</span> : null}</div>
              <div className="relative border-t border-line" style={{ height: lanes * 44 + 8 }} onClick={edit ? () => onAdd(date, pid) : undefined}>
                {mine.map((s, i) => {
                  const r = roleOf(roles, s.roleId), c = r?.color ?? NO_ROLE, clash = overlapsOf(shifts, s).length > 0;
                  const style = { top: 4 + lane[i]! * 44, height: 38, left: pct(s.from), width: `calc(${pct(s.to)} - ${pct(s.from)})`, borderLeft: `4px ${r ? "solid" : "dashed"} ${c}`, background: r ? `${c}1a` : "#f2f3f5", boxShadow: clash ? "0 0 0 2px var(--color-warn)" : undefined };
                  const body = <><b className="block truncate text-[12px] leading-tight">{minLabel(s.from)} – {minLabel(s.to)}</b><span className="block truncate text-[11.5px] text-muted">{r?.name ?? "No role"}{clash ? <b className="text-warn"> · Overlaps</b> : null}</span></>;
                  return edit
                    ? <button key={s.id} onClick={(e) => { e.stopPropagation(); onOpen(s); }} style={style} className="absolute overflow-hidden rounded-lg px-1.5 text-left">{body}</button>
                    : <div key={s.id} style={style} className="absolute overflow-hidden rounded-lg px-1.5">{body}</div>;
                })}
              </div>
            </div>);
        })}
      </div>
      <p className="border-t border-line px-2 py-3 text-[13px] text-muted">{clashes.length ? <span className="text-warn">Overlapping shifts: {clashes.join(", ")}. </span> : null}Red cells: nobody on duty.</p>
    </div>
  );
}
