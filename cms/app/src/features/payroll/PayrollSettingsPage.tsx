import { useEffect, useRef, useState } from "react";
import { PAY_DEFAULTS, PH_HOLIDAYS, PH_MULT, peso, todayISO, type Holiday, type PayRate, type PaySettings } from "@pm/shared";
import { Banner, Button, Card, Field, Icon, Segmented, Select, Sheet, toast } from "@pm/ui";
import { useLive, col } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { withDefaultHolidays } from "@/data/payrollPure";
import { savePaySettings, usePayRates, usePaySettings } from "@/data/payroll";
import { useTabLevel } from "@/lib/useTab";
import { useModuleActive } from "@/lib/modules";
import { AdminPage, SectionTitle } from "@/features/admin/AdminPage";
import { MultFields, RateSheet, DAYS } from "./RateSheet";
import { multText, parseMult, payPeople, samePay, type MultText, type PayPerson } from "./people";

interface StaffDoc { name?: string; username?: string; designation?: string; deleted?: boolean; active?: boolean; coachId?: string | null }
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

export default function PayrollSettingsPage() {
  const lvl = useTabLevel("a_payset"), active = useModuleActive("payroll"), ro = lvl !== "edit" || !active;
  const tenant = useLive((s) => s.tenant)!, coaches = useLive((s) => s.coaches);
  const { settings, loading } = usePaySettings(), { rates } = usePayRates();
  const staff = useLiveQuery<StaffDoc>(col(tenant, "staff"), [tenant]);
  const [period, setPeriod] = useState<PaySettings["period"]>(settings.period);
  const [mult, setMult] = useState<MultText>(multText(settings.mult));
  const [otH, setOtH] = useState(String(settings.otAfterMin / 60));
  const [hol, setHol] = useState(settings.holidays), [names, setNames] = useState(settings.holidayNames);
  const [year, setYear] = useState(todayISO().slice(0, 4));
  const [adding, setAdding] = useState(false), [edit, setEdit] = useState<PayPerson | null>(null), [busy, setBusy] = useState(false);
  const loaded = useRef(false);
  useEffect(() => { // fill the form once, so a live update never wipes what's being typed
    if (loading || loaded.current) return;
    loaded.current = true;
    setPeriod(settings.period); setMult(multText(settings.mult)); setOtH(String(settings.otAfterMin / 60)); setHol(settings.holidays); setNames(settings.holidayNames);
  }, [loading, settings]);

  const parsed = parseMult(mult), ot = Number(otH), badOt = !(ot >= 1 && ot <= 24);
  const dirty = !parsed || badOt || !samePay(settings, { ...settings, period, mult: parsed, otAfterMin: Math.round(ot * 60), ...withDefaultHolidays({ holidays: hol, holidayNames: names }) });
  const years = [...new Set([...Object.keys(hol).map((d) => d.slice(0, 4)), year, String(Number(todayISO().slice(0, 4)) + 1), todayISO().slice(0, 4)])].sort();
  const yearHol = Object.keys(hol).filter((d) => d.startsWith(year)).sort();
  const byId = new Map<string, PayRate>(rates.map((r) => [r.personId, r]));
  const people = payPeople(staff.rows, coaches, new Set(rates.filter((r) => r.active).map((r) => r.personId)));

  async function save() {
    if (!parsed || badOt) return;
    setBusy(true);
    try { await savePaySettings(tenant, { ...settings, period, mult: parsed, otAfterMin: Math.round(ot * 60), holidays: hol, holidayNames: names }); toast("Payroll settings saved"); }
    catch (e) { toast(`Settings didn't save: ${(e as Error).message}`, "error"); }
    setBusy(false);
  }
  function drop(d: string) {
    const { [d]: _a, ...h } = hol, { [d]: _b, ...n } = names;
    setHol(h); setNames(n);
  }
  return (
    <AdminPage readOnly={ro} intro="Pay period, multipliers, holidays and hourly rates. Changes to the first three apply when you save.">
      <section>
        <SectionTitle>Pay period</SectionTitle>
        <Card className="p-5"><Segmented label="Pay period" value={period} onChange={ro ? () => {} : setPeriod} options={[["weekly", "Weekly (Mon – Sun)"], ["semi", "1–15 and 16–end"]]} /></Card>
      </section>
      <section>
        <SectionTitle action={ro ? null : <Button variant="plain" onClick={() => { if (confirm("Reset all multipliers to the PH Labor Code defaults?")) { setMult(multText(PH_MULT)); setOtH(String(PAY_DEFAULTS.otAfterMin / 60)); } }}>Reset to PH defaults</Button>}>Pay multipliers</SectionTitle>
        <Card className="space-y-4 p-5">
          <p className="text-sm text-muted">Defaults follow the PH Labor Code. Set any to 1 if your venue is exempt. Each person can use these or their own.</p>
          <MultFields value={mult} onChange={setMult} disabled={ro} />
          <Field label="Overtime starts after (hours)" inputMode="decimal" value={otH} disabled={ro} onChange={(e) => setOtH(e.target.value.replace(/[^\d.]/g, ""))} error={badOt ? "Enter 1 to 24." : undefined} className="sm:max-w-[calc(50%-0.375rem)]" />
        </Card>
      </section>
      <section>
        <SectionTitle action={<Select label="Year" aria-label="Holiday year" value={year} onChange={(e) => setYear(e.target.value)} className="w-28">{years.map((y) => <option key={y}>{y}</option>)}</Select>}>Holidays {year}</SectionTitle>
        <Card className="divide-y divide-border overflow-hidden">
          <p className="p-4 text-sm text-muted">Filled in from the proclaimed PH holidays. Add local holidays, or remove ones your venue treats as normal days.</p>
          {yearHol.length ? yearHol.map((d) => (
            <div key={d} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <div className="min-w-0 flex-1"><p className="font-medium">{dayLabel(d)}</p><p className="truncate text-sm text-muted">{names[d] || "Holiday"}</p></div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${hol[d] === "regular" ? "bg-accent-soft text-accent" : "bg-fill text-muted"}`}>{hol[d] === "regular" ? "Regular" : "Special"}</span>
              {ro ? null : <Button variant="plain" aria-label={`Remove ${names[d] || dayLabel(d)}`} onClick={() => drop(d)}>Remove</Button>}
            </div>
          )) : <p className="p-4 text-sm text-muted">{Object.keys(PH_HOLIDAYS).some((d) => d.startsWith(year)) ? "PH holidays come back for a year with none. Keep at least one, or set its multipliers to 1." : `No holidays for ${year}.`}</p>}
          {ro ? null : <div className="p-3"><Button variant="tinted" onClick={() => setAdding(true)}><Icon name="add" />Add holiday</Button></div>}
        </Card>
      </section>
      {ro ? null : <div className="flex items-center justify-end gap-3">{!parsed || badOt ? <span className="text-sm text-danger">Fix the highlighted fields to save.</span> : dirty ? <span className="text-sm text-muted">Unsaved changes</span> : null}<Button busy={busy} disabled={!parsed || badOt || !dirty} onClick={() => void save()}>Save settings</Button></div>}
      <section>
        <SectionTitle>People and rates</SectionTitle>
        <Card className="divide-y divide-border overflow-hidden">
          <p className="p-4 text-sm text-muted">Only people added here show up in payroll. A coach's duty rate is separate from their coaching pay.</p>
          {staff.error ? <Banner kind="warn" icon="error">{staff.error}</Banner> : null}
          {people.map((p) => {
            const r = byId.get(p.id), on = !!r?.active;
            return (
              <div key={p.id} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                <div className="min-w-0 flex-1 basis-40"><p className="truncate font-medium">{p.name}</p>{p.designation ? <p className="truncate text-sm text-muted">{p.designation}{on ? "" : ", not on payroll"}</p> : on ? null : <p className="text-sm text-muted">Not on payroll</p>}</div>
                {on ? <p className="text-sm text-muted"><b className="text-ink">{peso(r!.rate)}</b> /h · {r!.restDays.length ? r!.restDays.map((d) => DAYS[d]).join(", ") : "No rest day"} · {r!.mult ? "Custom multipliers" : "Venue multipliers"}</p> : null}
                {on || !ro ? <Button variant={on ? "plain" : "tinted"} onClick={() => setEdit(p)} aria-label={`${on ? "Edit" : "Add to payroll"}: ${p.name}`}>{on ? (ro ? "View" : "Edit") : "Add to payroll"}</Button> : null}
              </div>
            );
          })}
          {!people.length ? <p className="p-4 text-sm text-muted">No staff or coaches yet.</p> : null}
        </Card>
      </section>
      {adding ? <AddHoliday year={year} taken={hol} onClose={() => setAdding(false)} onAdd={(d, n, k) => { setHol({ ...hol, [d]: k }); setNames({ ...names, [d]: n }); setYear(d.slice(0, 4)); setAdding(false); }} /> : null}
      {edit ? <RateSheet key={edit.id} tenant={tenant} person={edit} rate={byId.get(edit.id)} venue={parsed ?? settings.mult} ro={ro} onClose={() => setEdit(null)} /> : null}
    </AdminPage>
  );
}

function AddHoliday({ year, taken, onClose, onAdd }: { year: string; taken: Record<string, Holiday>; onClose: () => void; onAdd: (d: string, name: string, k: Holiday) => void }) {
  const [d, setD] = useState(""), [name, setName] = useState(""), [k, setK] = useState<Holiday>("special");
  const dup = !!taken[d], ok = /^\d{4}-\d{2}-\d{2}$/.test(d) && !dup && name.trim().length > 0;
  return (
    <Sheet open onClose={onClose} title="Add holiday" footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!ok} onClick={() => onAdd(d, name.trim(), k)}>Add</Button></>}>
      <div className="space-y-4">
        <Field label="Date" type="date" value={d} min={`${year}-01-01`} onChange={(e) => setD(e.target.value)} error={dup ? "That date is already a holiday." : undefined} />
        <Field label="Name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <div><p className="mb-1.5 text-sm font-medium text-muted">Type</p><Segmented label="Holiday type" value={k} onChange={setK} options={[["regular", "Regular"], ["special", "Special"]]} /></div>
      </div>
    </Sheet>
  );
}
