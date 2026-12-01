import { useState } from "react";
import { coachLimit, coachLimitUsed, peso, type CoachProfile } from "@pm/shared";
import { Button, Icon } from "@pm/ui";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { useSession } from "@/stores/session";
import { useCoachSeries } from "@/data/coachAvail";
import { CoachProfileSheet } from "./CoachProfileSheet";

/** Coaches › Coaches: every coach profile, their prices and login, and Add coach (coach limit from the license). */
export function CoachListView({ edit, onCalendar }: { edit: boolean; onCalendar: (coachId: string) => void }) {
  const coaches = useLive((s) => s.coaches), tenant = useLive((s) => s.tenant)!;
  const limit = coachLimit(useSession((s) => s.license?.limits)), used = coachLimitUsed(coaches);
  const staff = useLiveQuery<{ name?: string; username?: string; role: string; active: boolean; coachId?: string }>(col(tenant, "staff"), [tenant]);
  const series = useCoachSeries(null);
  const [open, setOpen] = useState<CoachProfile | "new" | null>(null);
  const linkable = staff.rows.filter((s) => s.active && s.role !== "coach" && !s.coachId).map((s) => ({ id: s.id, name: s.name || s.username || "Staff", role: s.role }));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-muted">{used} of {limit} coaches in use.</p>
        {edit ? <Button onClick={() => setOpen("new")} disabled={used >= limit}><Icon name="person_add" />Add coach</Button> : null}
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
        {coaches.map((c) => (
          <li key={c.id}><button onClick={() => setOpen(c)} className={`flex min-h-16 w-full items-center gap-3 px-4 py-2 text-left hover:bg-bg ${c.active ? "" : "opacity-55"}`}>
            <span className="grid size-10 shrink-0 place-items-center rounded-full font-semibold text-white" style={{ background: c.color }}>{c.name.replace(/^coach\s+/i, "").slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1"><b className="block truncate font-medium">{c.name}</b>
              <span className="block truncate text-[13px] text-muted">{c.uid ? (c.email || "Staff login") : "No login yet"}{c.active ? (c.bookable ? "" : ", not bookable") : ", turned off"}</span></span>
            <span className="text-right text-[13px] text-muted"><b className="num block text-[15px] text-ink">{peso(c.clientRate)}/hr</b>pays {peso(c.payRate)}</span>
            <Icon name="chevron_right" className="text-muted" />
          </button></li>))}
        {!coaches.length ? <li className="p-8 text-center text-muted">No coaches yet. {edit ? "Add your first coach to set their hours and prices." : ""}</li> : null}
      </ul>
      {open ? <CoachProfileSheet coach={open === "new" ? null : open} series={open === "new" ? [] : series.rows.filter((s) => s.coachId === open.id)} staff={linkable} edit={edit}
        onClose={() => setOpen(null)} onOpenCalendar={open === "new" ? undefined : () => { const id = open.id; setOpen(null); onCalendar(id); }} /> : null}
    </div>
  );
}
