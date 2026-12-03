import { useState } from "react";
import { payChecks, periodOf, periodShift, peso, todayISO, type PayCheck } from "@pm/shared";
import { Banner, Button, Icon, Segmented, toast } from "@pm/ui";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { useRoster } from "@/data/roster";
import { copyFromSchedule, usePastRuns, usePayRates, usePaySettings, usePeriodEntries, usePeriodRun } from "@/data/payroll";
import { useSession } from "@/stores/session";
import { useTabLevel } from "@/lib/useTab";
import { useModuleActive } from "@/lib/modules";
import { RunsList, RunView } from "./RunView";
import { coachLogins } from "./people";
import { AddHoursSheet, PersonHours } from "./PersonHours";
import { dShort, dur, periodLabel, personRows, type PersonRow } from "./hoursPure";

const chipText = (c: PayCheck[]): string => {
  if (c.length > 1) return `${c.length} to check`;
  const x = c[0]!;
  return { long: "Long day", overlap: "Overlap", edited: "1 edited", noHours: `No hours ${dShort(x.date)}`, flatHoliday: "Plain holiday rate" }[x.kind];
};
const Chip = ({ checks }: { checks: PayCheck[] }) => checks.length
  ? <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] px-2.5 py-1 text-xs font-medium text-[#9A3412]"><Icon name={checks[0]!.kind === "edited" && checks.length === 1 ? "edit" : "error"} size={14} />{chipText(checks)}</span>
  : null;

export default function PayrollPage() {
  const tenant = useLive((s) => s.tenant)!, by = useSession((s) => s.user?.uid ?? ""), staffName = useLive((s) => s.staffName) || "";
  const lvl = useTabLevel("a_pay"), active_ = useModuleActive("payroll");
  const { settings } = usePaySettings(), { rates } = usePayRates();
  const [anchor, setAnchor] = useState(todayISO()), [personId, setPersonId] = useState<string | null>(null), [adding, setAdding] = useState(false), [busy, setBusy] = useState(false);
  const [view, setView] = useState<"hours" | "runs">("hours"), [reviewing, setReviewing] = useState(false);
  const { start, end } = periodOf(anchor, settings.period), { run, loading: runLoading, error: runError, reload: reloadRun } = usePeriodRun(start), final = run?.status === "final", ro = lvl !== "edit" || !active_ || final || runLoading || !!runError;
  const active = rates.filter((r) => r.active), ids = new Set(active.map((r) => r.personId));
  const entries = usePeriodEntries(start, end), roster = useRoster(start, end);
  // staff docs are admin-only: on a permission error designations stay blank
  const staff = useLiveQuery<{ designation?: string; coachId?: string | null }>(col(tenant, "staff"), [tenant]);
  const desig = (id: string) => staff.rows.find((s) => s.id === id)?.designation ?? "";
  // schedule shifts carry the coach profile id; payroll keys a coach with a login by the login uid
  const coachLogin = coachLogins(staff.rows, useLive((s) => s.coaches));

  const mine = entries.rows.filter((e) => ids.has(e.personId));
  const checks = payChecks(mine, roster.rows.map((x) => ({ ...x, personId: coachLogin.get(x.personId) ?? x.personId })).filter((x) => ids.has(x.personId)), active, settings);
  const rows = personRows(mine, active, settings, checks);
  const tot = rows.reduce((a, r) => ({ min: a.min + r.minutes, ot: a.ot + r.ot, sp: a.sp + r.special, night: a.night + r.night, reg: a.reg + r.regular, pay: a.pay + r.gross }), { min: 0, ot: 0, sp: 0, night: 0, reg: 0, pay: 0 });
  const hols = Object.keys(settings.holidays).filter((d) => d >= start && d <= end).sort();
  const go = (n: number) => setAnchor(periodShift(start, settings.period, n).start);
  const past = usePastRuns(), role = useSession((s) => s.claims?.r), venue = useSession((s) => s.branding?.name ?? s.claims?.t.toUpperCase() ?? "");
  const expOn = useModuleActive("expenses"), withExpenses = expOn && (role === "admin" || role === "owner" || role === "superadmin");
  const noExp = withExpenses ? null : !expOn ? "Expenses isn't on for this venue, so no Payroll expenses are added. Turn on Expenses to pay from the app." : "Only admins and owners add Payroll expenses, so none are added.";
  const person = personId ? rows.find((r) => r.personId === personId) : null;

  if (person) {
    return <PersonHours key={person.personId} person={person} rate={active.find((r) => r.personId === person.personId)!} designation={desig(person.personId)} entries={mine.filter((e) => e.personId === person.personId)}
      start={start} end={end} settings={settings} ro={ro} final={final} by={by} tenant={tenant} onBack={() => setPersonId(null)} onChanged={entries.reload} />;
  }

  if (reviewing) {
    return <RunView key={start} tenant={tenant} by={by} byName={staffName} venue={venue} start={start} end={end} settings={settings} rates={active} entries={mine} run={run} desig={desig} openChecks={checks.length}
      loading={runLoading || entries.loading} error={runError || entries.error} canEdit={lvl === "edit" && active_} withExpenses={withExpenses} noExp={noExp} onBack={() => setReviewing(false)} onChanged={() => { reloadRun(); entries.reload(); past.reload(); }} />;
  }

  async function copy() {
    setBusy(true);
    try { const n = await copyFromSchedule(tenant, start, end, ids, by, coachLogin); entries.reload(); toast(n ? `${n} ${n === 1 ? "entry" : "entries"} added` : "Nothing new to copy"); }
    catch (e) { toast(`Couldn't copy: ${(e as Error).message}`, "error"); }
    setBusy(false);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-5 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-xl font-semibold">Payroll</h1>
        <Segmented label="Payroll view" value={view} onChange={setView} options={[["hours", "Hours"], ["runs", "Runs"]]} />
      </div>
      {view === "runs" ? (past.loading ? <p className="text-muted">Loading…</p> : <RunsList rows={past.rows} onOpen={(s) => { setAnchor(s); setView("hours"); setReviewing(true); }} />) : <>
      {final ? <Banner kind="info" icon="lock">This period is finalized. Void the payroll to change hours.</Banner> : lvl !== "edit" || !active_ ? <Banner kind="info" icon="visibility">You can view this page but not change it.</Banner> : null}
      {runError || entries.error ? <Banner kind="warn" icon="error">Couldn't load this period. Reload the page to try again.</Banner> : null}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center">
          <Button variant="plain" className="px-2" aria-label="Previous period" onClick={() => go(-1)}><Icon name="chevron_left" /></Button>
          <b className="min-w-36 text-center">{periodLabel(start, end)}</b>
          <Button variant="plain" className="px-2" aria-label="Next period" onClick={() => go(1)}><Icon name="chevron_right" /></Button>
        </div>
        {hols.length ? <span className="inline-flex items-center gap-1 rounded-full bg-fill px-2.5 py-1 text-xs font-medium text-muted"><Icon name="event" size={14} />{hols.length === 1 ? `1 holiday · ${dShort(hols[0]!)}` : `${hols.length} holidays`}</span> : null}
        {ro ? null : (
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="plain" busy={busy} onClick={() => void copy()}><Icon name="content_copy" />Copy from schedule</Button>
            <Button variant="tinted" disabled={!rows.length} onClick={() => setAdding(true)}><Icon name="add" />Add hours</Button>
          </div>
        )}
        <Button variant={ro ? "tinted" : "plain"} className={ro ? "ml-auto" : ""} disabled={!rows.length} onClick={() => setReviewing(true)}><Icon name="receipt_long" />Review payroll</Button>
      </div>

      {checks.length ? <Banner kind="warn" icon="error"><b>{checks.length} {checks.length === 1 ? "thing" : "things"} to check</b> before you finalize. {checks.slice(0, 3).map((c) => c.text).join(" ")}</Banner> : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {([["People", String(rows.length)], ["Hours", dur(tot.min)], ["Overtime", dur(tot.ot)], ["Estimated pay", peso(tot.pay)]] as const).map(([k, v]) => (
          <div key={k} className="rounded-[var(--radius-field)] border border-border p-3"><p className="text-sm text-muted">{k}</p><p className="text-lg font-semibold tabular-nums">{v}</p></div>
        ))}
      </div>

      {entries.loading ? <p className="text-muted">Loading…</p> : !rows.length ? <p className="text-muted">No one is on payroll yet. Add people and rates in Settings › Payroll.</p> : (
        <>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-sm tabular-nums">
              <thead><tr className="text-left text-muted"><th className="py-2 font-medium">Person</th><th className="pl-4 text-right font-medium">Regular</th><th className="pl-4 text-right font-medium">OT</th><th className="pl-4 text-right font-medium">Holiday / rest day</th><th className="pl-4 text-right font-medium">Night</th><th className="pl-4 text-right font-medium">Est. pay</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.personId} className="border-t border-border">
                    <td className="py-0.5"><PersonButton r={r} d={desig(r.personId)} onOpen={() => setPersonId(r.personId)} /></td>
                    <td className="pl-4 text-right">{dur(r.regular)}</td><td className="pl-4 text-right">{dur(r.ot)}</td><td className="pl-4 text-right">{dur(r.special)}</td><td className="pl-4 text-right">{dur(r.night)}</td>
                    <td className="pl-4 text-right font-semibold">{peso(r.gross)}</td><td className="pl-3"><Chip checks={r.checks} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="border-t border-border font-semibold"><td className="py-2">Total</td><td className="pl-4 text-right">{dur(tot.reg)}</td><td className="pl-4 text-right">{dur(tot.ot)}</td><td className="pl-4 text-right">{dur(tot.sp)}</td><td className="pl-4 text-right">{dur(tot.night)}</td><td className="pl-4 text-right">{peso(tot.pay)}</td><td /></tr></tfoot>
            </table>
          </div>
          <div className="divide-y divide-border md:hidden">
            {rows.map((r) => (
              <button key={r.personId} onClick={() => setPersonId(r.personId)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                <span className="min-w-0 flex-1"><b className="block truncate">{r.name}</b><span className="block truncate text-sm text-muted">{dur(r.minutes)}{r.ot ? ` · ${dur(r.ot)} OT` : ""}{r.checks.length ? <span className="text-[#9A3412]"> · {chipText(r.checks)}</span> : null}</span></span>
                <b className="tabular-nums">{peso(r.gross)}</b><Icon name="chevron_right" className="text-muted" />
              </button>
            ))}
          </div>
        </>
      )}
      <p className="text-sm text-muted">Estimated pay only. Coaching fees are paid in Coaches › Payouts.</p>
      {adding ? <AddHoursSheet people={rows.map((r) => ({ id: r.personId, name: r.name }))} rates={active} start={start} end={end} tenant={tenant} by={by} onClose={() => setAdding(false)} onSaved={entries.reload} /> : null}
      </>}
    </div>
  );
}

function PersonButton({ r, d, onOpen }: { r: PersonRow; d: string; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="min-h-11 text-left" aria-label={`Open hours: ${r.name}`}>
      <b className="block">{r.name}</b><span className="text-muted">{d ? `${d} · ` : ""}{peso(r.rate)}/h</span>
    </button>
  );
}
