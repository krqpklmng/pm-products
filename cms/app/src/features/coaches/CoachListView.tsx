import { useState } from "react";
import { coachLimit, coachLimitUsed, peso, type CoachProfile } from "@pm/shared";
import { Button, Field, Icon, toast } from "@pm/ui";
import { fromCentavos, toCentavos } from "@/lib/money";
import { saveVenueCharge, useVenueCharge } from "@/data/coachSettings";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { useSession } from "@/stores/session";
import { useCoachSeries } from "@/data/coachAvail";
import { CoachProfileSheet } from "./CoachProfileSheet";

/** Coaches › Coaches: every coach profile and login, Add coach (coach limit from the license), and the venue charge to coaches. */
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
            <Icon name="chevron_right" className="text-muted" />
          </button></li>))}
        {!coaches.length ? <li className="p-8 text-center text-muted">No coaches yet. {edit ? "Add your first coach to set their hours and prices." : ""}</li> : null}
      </ul>
      <VenueCharge edit={edit} />
      {open ? <CoachProfileSheet coach={open === "new" ? null : open} series={open === "new" ? [] : series.rows.filter((s) => s.coachId === open.id)} staff={linkable} edit={edit}
        onClose={() => setOpen(null)} onOpenCalendar={open === "new" ? undefined : () => { const id = open.id; setOpen(null); onCalendar(id); }} /> : null}
    </div>
  );
}

/** What the venue charges each coach per coaching hour; deducted automatically in payouts. */
function VenueCharge({ edit }: { edit: boolean }) {
  const { rate, loading } = useVenueCharge();
  const [v, setV] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const val = v ?? fromCentavos(rate), c = val.trim() === "" ? 0 : toCentavos(val), ok = Number.isFinite(c) && c >= 0;
  async function save() {
    setBusy(true);
    try { await saveVenueCharge(c); setV(null); toast(c ? `Venue charge set to ${peso(c)} per hour` : "Venue charge turned off"); }
    catch { toast("Couldn't save. Check your connection and try again.", "error"); } finally { setBusy(false); }
  }
  return (
    <section className="mt-6 rounded-[var(--radius-card)] border border-border p-4">
      <h2 className="text-[15px] font-semibold">Venue charge to coaches</h2>
      <p className="mb-3 text-[14px] text-muted">Taken from each coach's payout for every coaching hour. Leave at 0 if coaches keep the whole fee.</p>
      {edit ? <div className="flex items-end gap-2">
        <Field className="max-w-[200px]" label="Per hour (₱)" inputMode="decimal" value={loading ? "" : val} onChange={(e) => setV(e.target.value)} placeholder="0" error={ok ? undefined : "Enter a peso amount."} />
        <Button variant="tinted" busy={busy} disabled={!ok || c === rate} onClick={() => void save()}>Save</Button>
      </div> : <p className="num text-[15px]">{rate ? `${peso(rate)} per hour` : "None"}</p>}
    </section>
  );
}
