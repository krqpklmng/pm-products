import { useState } from "react";
import { isoPlus, todayISO, weekDates, type DutyRole, type RosterShift } from "@pm/shared";
import { Button, Icon, Segmented } from "@pm/ui";
import { useBK } from "@/data/bookings";
import { useDutyRoles, useRoster } from "@/data/roster";
import { useTabLevel } from "@/lib/useTab";
import { useSession } from "@/stores/session";
import { DayGrid, MonthGrid, NO_ROLE, WeekGrid } from "./Grids";
import { RolesSheet } from "./RolesSheet";
import { ShiftSheet, type ShiftMode } from "./ShiftSheet";

const monthEnd = (ym: string) => `${ym}-${String(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate()).padStart(2, "0")}`;
const shiftMonth = (ym: string, k: number) => { const d = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + k, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`; };

/** Staff schedule: managers assign, everyone views. */
export default function SchedulePage() {
  const edit = useTabLevel("sched") === "edit";
  const me = useSession((s) => s.user?.uid);
  const hours = useBK((s) => s.schedule);
  const today = todayISO();
  const [view, setView] = useState<"day" | "week" | "month">("week");
  const [anchor, setAnchor] = useState(today);
  const [sheet, setSheet] = useState<ShiftMode | null>(null);
  const [rolesOpen, setRolesOpen] = useState(false);
  const [filter, setFilter] = useState<string>("all");
  const month = anchor.slice(0, 7);
  const days = weekDates(anchor);
  const [from, to] = view === "day" ? [anchor, anchor] : view === "week" ? [days[0]!, days[6]!] : [`${month}-01`, monthEnd(month)];
  const q = useRoster(from, to), roles = useDutyRoles();
  const all = q.rows as RosterShift[];
  const shown = filter === "all" ? all : all.filter((s) => (filter === "none" ? !s.roleId : s.roleId === filter));
  const step = (k: number) => setAnchor(view === "day" ? isoPlus(anchor, k) : view === "week" ? isoPlus(anchor, 7 * k) : `${shiftMonth(month, k)}-01`);
  const title = view === "day" ? new Date(`${anchor}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : view === "week" ? `${new Date(`${from}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" })} – ${new Date(`${to}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}` : new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
  const R: DutyRole[] = roles.rows;
  return (
    <div className="mx-auto max-w-5xl px-4 py-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold">Schedule</h1>
        <Segmented label="View" value={view} onChange={setView} options={[["day", "Day"], ["week", "Week"], ["month", "Month"]]} />
        {edit ? <Button variant="tinted" onClick={() => setRolesOpen(true)}>Duty roles</Button> : null}
        {edit ? <Button onClick={() => setSheet({ kind: "new", date: today })}><Icon name="add" />Add shift</Button> : null}
      </div>
      <div className="mb-2 flex items-center justify-between">
        <button aria-label={`Previous ${view}`} onClick={() => step(-1)} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_left" /></button>
        <div className="text-center"><b>{title}</b>{anchor !== today ? <button onClick={() => setAnchor(today)} className="ml-3 text-sm text-accent">Today</button> : null}</div>
        <button aria-label={`Next ${view}`} onClick={() => step(1)} className="grid size-11 place-items-center rounded-full hover:bg-fill"><Icon name="chevron_right" /></button>
      </div>
      <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Show duty role">
        {[{ id: "all", name: "Everyone", color: "" }, ...R, { id: "none", name: "No role", color: NO_ROLE }].map((r) => (
          <button key={r.id} aria-pressed={filter === r.id} onClick={() => setFilter(r.id)} className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium ${filter === r.id ? "bg-ink text-white" : "bg-fill"}`}>{r.color ? <i className="size-2.5 rounded-sm" style={{ background: r.color }} /> : null}{r.name}</button>))}
      </div>
      {q.error ? <p className="text-danger">{q.error}</p> : q.loading ? <p className="py-10 text-center text-muted">Loading…</p> : view === "day"
        ? <DayGrid date={anchor} shifts={shown} roles={R} me={me} hours={hours} edit={edit} onAdd={(date, personId) => setSheet({ kind: "new", date, personId })} onOpen={(s) => setSheet({ kind: "edit", shift: s })} />
        : view === "week"
        ? <WeekGrid anchor={anchor} shifts={shown} roles={R} me={me} today={today} edit={edit} onAdd={(date, personId) => setSheet({ kind: "new", date, personId })} onOpen={(s) => setSheet({ kind: "edit", shift: s })} />
        : <MonthGrid month={month} shifts={shown} roles={R} today={today} onDay={(d) => { setAnchor(d); setView("day"); }} />}
      {sheet ? <ShiftSheet key={sheet.kind === "edit" ? sheet.shift.id : `${sheet.date}${sheet.personId ?? ""}`} mode={sheet} onClose={() => setSheet(null)} roles={R} shifts={all} hours={hours} /> : null}
      <RolesSheet open={rolesOpen} onClose={() => setRolesOpen(false)} roles={R} shifts={all} />
    </div>
  );
}
