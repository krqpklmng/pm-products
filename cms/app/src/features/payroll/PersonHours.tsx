import { useState } from "react";
import { bucketLabel, minLabel, peso, type PayRate, type PaySettings, type TimeEntry } from "@pm/shared";
import { Banner, Button, Field, Icon, Select, Sheet, toast } from "@pm/ui";
import { deleteEntry, saveEntry } from "@/data/payroll";
import { dayName, dayRows, dRow, dShort, hmDash, money, parseDraft, periodLabel, toHHMM, type DayRow, type Draft, type PersonRow } from "./hoursPure";

interface Edit extends Draft { id: string | null; date: string; reason: string }
const clock = (m: number) => `${minLabel(m)}${m >= 1440 ? " +1" : ""}`;
const input = "min-h-11 rounded-[var(--radius-field)] bg-fill px-2 text-ink outline-none ring-accent focus:ring-2";
const Z = ({ min, children }: { min: number; children: React.ReactNode }) => <span className={min > 0 ? "" : "text-muted"}>{children}</span>;

const Src = ({ e }: { e: TimeEntry }) => {
  if (e.runId) return <span title="Finalized" aria-label="Finalized"><Icon name="lock" size={18} className="text-muted" /></span>;
  if (e.edited?.length) return <span title="Edited" aria-label="Edited"><Icon name="edit" size={18} className="text-[#9A3412]" /></span>;
  const [t, l] = e.source === "schedule" ? ["From schedule", "S"] : e.source === "clock" ? ["From the clock", "C"] : ["Added by hand", "M"];
  return <span title={t} aria-label={t} className="inline-grid size-5 place-items-center rounded bg-fill text-xs font-semibold text-muted">{l}</span>;
};

export function PersonHours({ person, rate, designation, entries, start, end, settings, ro, final, by, tenant, onBack, onChanged }: {
  person: PersonRow; rate: PayRate; designation: string; entries: TimeEntry[]; start: string; end: string; settings: PaySettings; ro: boolean; final: boolean; by: string; tenant: string; onBack: () => void; onChanged: () => void;
}) {
  const [edit, setEdit] = useState<Edit | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [adding, setAdding] = useState(false);
  const rows = dayRows(start, end, entries, rate, settings), mult = rate.mult ?? settings.mult;
  const locked = final || entries.some((e) => e.runId);
  const open = (r: Partial<Edit> & { date: string }) => { setErr(""); setEdit({ id: null, from: "09:00", to: "17:00", brk: "0", reason: "", ...r }); };
  const openEntry = (e: TimeEntry) => open({ id: e.id, date: e.date, from: toHHMM(e.from), to: toHHMM(e.to), brk: String(e.breakMin) });
  const was = (id: string | null) => { const e = entries.find((x) => x.id === id); return e ? `${minLabel(e.from)} – ${minLabel(e.to)}` : ""; };

  async function save() {
    if (!edit) return;
    const p = parseDraft(edit), old = entries.find((e) => e.id === edit.id);
    if (p.err) return setErr(p.err);
    if (old && old.from === p.from && old.to === p.to && old.breakMin === p.brk) return setEdit(null);
    if (old && !edit.reason.trim()) return setErr("Add a reason for the change.");
    setBusy(true);
    try {
      const base = old ?? { personId: person.personId, personKind: rate.personKind, personName: person.name, date: edit.date, source: "manual" as const, rosterId: null, note: null, runId: null, edited: null };
      await saveEntry(tenant, { ...base, from: p.from!, to: p.to!, breakMin: p.brk }, old ? edit.reason.trim() : null, by);
      setEdit(null); onChanged(); toast(old ? "Hours changed" : "Hours added");
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  async function remove() {
    const old = entries.find((e) => e.id === edit?.id);
    if (!old || !confirm(`Delete these hours (${dShort(old.date)}, ${was(old.id)})? This can't be undone.`)) return;
    setBusy(true);
    try { await deleteEntry(tenant, old, by); setEdit(null); onChanged(); toast("Hours deleted"); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }

  const editor = (r: DayRow, existing: boolean) => edit && (
    <>
      <tr className="bg-accent-soft/50">
        <td className="whitespace-nowrap pl-2">{dRow(r.date)}</td>
        <td><input aria-label="In" type="time" className={input} value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value })} /></td>
        <td><input aria-label="Out" type="time" className={input} value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} /></td>
        <td className="text-right"><input aria-label="Break in minutes" inputMode="numeric" className={`${input} w-16 text-right`} value={edit.brk} onChange={(e) => setEdit({ ...edit, brk: e.target.value.replace(/\D/g, "") })} /></td>
        <td colSpan={6} className="pl-3 text-muted">{parseDraft(edit).to! >= 1440 ? "Out is the next day. " : ""}Break in minutes.</td>
      </tr>
      <tr className="bg-accent-soft/50">
        <td />
        <td colSpan={9} className="pb-2">
          <div className="flex flex-wrap items-center gap-2">
            {existing ? <><span className="text-[13px] text-muted">Was {was(edit.id)}.</span><Field label="Reason" className="min-w-48 flex-1" value={edit.reason} maxLength={120} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} /></> : <span className="flex-1" />}
            {err ? <span role="alert" className="basis-full text-[13px] text-danger">{err}</span> : null}
            {existing ? <Button variant="plain" className="text-danger" disabled={busy} onClick={() => void remove()}>Delete</Button> : null}
            <Button variant="plain" disabled={busy} onClick={() => setEdit(null)}>Cancel</Button>
            <Button busy={busy} onClick={() => void save()}>Save</Button>
          </div>
        </td>
      </tr>
    </>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-3 px-5 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="plain" aria-label="Back to payroll" onClick={onBack}><Icon name="arrow_back" /></Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold">{person.name}</h1>
          <p className="text-sm text-muted">{designation ? `${designation} · ` : ""}{periodLabel(start, end)} · {peso(rate.rate)}/h · {rate.restDays.length ? `rest day ${rate.restDays.map(dayName).join(", ")}` : "no rest day"}</p>
        </div>
        {ro ? null : <Button variant="tinted" onClick={() => setAdding(true)}><Icon name="add" />Add hours</Button>}
      </div>
      {locked ? <Banner kind="info" icon="lock">This period is finalized. Void the payroll to change hours.</Banner> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-sm tabular-nums">
          <thead><tr className="text-left text-muted">{["Date", "In", "Out", "Break", "Hours", "OT", "Night", "Day", "Pay"].map((h, i) => <th key={h} className={`py-2 font-medium ${i === 0 ? "pl-2" : ""} ${[3, 4, 5, 6, 8].includes(i) ? "pl-3 text-right" : i === 7 ? "pl-4" : ""}`}>{h}</th>)}<th className="w-20"><span className="sr-only">Source and actions</span></th></tr></thead>
          <tbody>
            {rows.map((r, i) => {
              const e = r.entry, last = rows[i + 1]?.date !== r.date, editable = !ro && (!e || !e.runId);
              const here = edit && edit.date === r.date;
              if (!e) {
                if (here && !edit.id) return <EditFragment key={r.key}>{editor(r, false)}</EditFragment>;
                return (
                  <tr key={r.key} className="h-11 border-t border-border text-muted">
                    <td className="pl-2">{dRow(r.date)}</td>
                    <td colSpan={7}>{r.kind === "ordinary" ? "Off" : r.kind.endsWith("Rest") || r.kind === "rest" ? "Rest day" : "Holiday"}</td><td />
                    <td className="text-right">{editable ? <Button variant="plain" className="px-3" aria-label={`Add hours ${dShort(r.date)}`} onClick={() => open({ date: r.date })}><Icon name="add" /></Button> : null}</td>
                  </tr>
                );
              }
              const cell = (t: string, key: string) => editable ? <button className="min-h-11 text-left hover:underline" aria-label={`Edit ${key}, ${dShort(r.date)}`} onClick={() => openEntry(e)}>{t}</button> : t;
              return (
                <EditFragment key={r.key}>
                  {here && edit.id === e.id ? editor(r, true) : (
                    <tr className={`h-11 ${r.first ? "border-t border-border" : ""}`}>
                      <td className="pl-2">{r.first ? dRow(r.date) : ""}</td>
                      <td>{cell(clock(e.from), "in")}</td><td>{cell(clock(e.to), "out")}</td>
                      <td className="pl-3 text-right">{cell(hmDash(e.breakMin), "break")}</td>
                      <td className="pl-3 text-right">{r.first ? <Z min={r.hours}>{hmDash(r.hours)}</Z> : null}</td>
                      <td className="pl-3 text-right">{r.first ? <Z min={r.ot}>{hmDash(r.ot)}</Z> : null}</td>
                      <td className="pl-3 text-right">{r.first ? <Z min={r.night}>{hmDash(r.night)}</Z> : null}</td>
                      <td className="pl-4">{r.first ? (r.kind === "ordinary" ? <span className="text-muted">Ordinary</span> : <span className="rounded-full bg-fill px-2 py-0.5 text-xs font-medium">{bucketLabel(r.kind, mult)}</span>) : null}</td>
                      <td className="pl-3 text-right">{r.first ? money(r.pay) : ""}</td>
                      <td><span className="flex items-center justify-end gap-1"><Src e={e} />{editable && last && !(here && !edit.id) ? <Button variant="plain" className="px-2" aria-label={`Add another stint ${dShort(r.date)}`} onClick={() => open({ date: r.date, from: toHHMM(e.to), to: "", brk: "0" })}><Icon name="add" /></Button> : null}</span></td>
                    </tr>
                  )}
                  {last && here && !edit.id ? editor(r, false) : null}
                </EditFragment>
              );
            })}
          </tbody>
          <tfoot><tr className="border-t border-border font-semibold"><td className="py-2 pl-2" colSpan={4}>Total</td><td className="text-right">{hmDash(person.minutes)}</td><td className="text-right">{hmDash(person.ot)}</td><td className="text-right">{hmDash(person.night)}</td><td className="pl-4" /><td className="text-right">{money(person.gross)}</td><td /></tr></tfoot>
        </table>
      </div>
      <p className="text-sm text-muted">S From schedule · M Added by hand · Edited rows show a pencil · Hours as h:mm</p>
      {adding ? <AddHoursSheet people={[{ id: person.personId, name: person.name }]} rates={[rate]} start={start} end={end} tenant={tenant} by={by} onClose={() => setAdding(false)} onSaved={onChanged} /> : null}
    </div>
  );
}
const EditFragment = ({ children }: { children: React.ReactNode }) => <>{children}</>;

export function AddHoursSheet({ people, rates, start, end, tenant, by, onClose, onSaved }: {
  people: { id: string; name: string }[]; rates: PayRate[]; start: string; end: string; tenant: string; by: string; onClose: () => void; onSaved: () => void;
}) {
  const [who, setWho] = useState(people[0]!.id), [date, setDate] = useState(start), [d, setD] = useState<Draft>({ from: "09:00", to: "17:00", brk: "0" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const p = parseDraft(d), r = rates.find((x) => x.personId === who)!, badDate = !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < start || date > end;
  async function save() {
    if (p.err || badDate) return;
    setBusy(true);
    try {
      await saveEntry(tenant, { personId: who, personKind: r.personKind, personName: r.personName, date, from: p.from!, to: p.to!, breakMin: p.brk, source: "manual", rosterId: null, note: null, runId: null, edited: null }, null, by);
      onSaved(); toast("Hours added"); onClose();
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  return (
    <Sheet open onClose={onClose} title="Add hours" footer={<><Button variant="plain" onClick={onClose}>Cancel</Button><Button busy={busy} disabled={!!p.err || badDate} onClick={() => void save()}>Add</Button></>}>
      <div className="space-y-4">
        {people.length > 1 ? <Select label="Person" value={who} onChange={(e) => setWho(e.target.value)}>{people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select> : <p className="font-medium">{people[0]!.name}</p>}
        <Field label="Date" type="date" min={start} max={end} value={date} onChange={(e) => setDate(e.target.value)} error={badDate ? `Pick a day from ${dShort(start)} to ${dShort(end)}.` : undefined} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="In" type="time" value={d.from} onChange={(e) => setD({ ...d, from: e.target.value })} />
          <Field label="Out" type="time" value={d.to} onChange={(e) => setD({ ...d, to: e.target.value })} hint={p.to !== null && p.to >= 1440 ? "Next day" : undefined} />
        </div>
        <Field label="Break (minutes)" inputMode="numeric" value={d.brk} onChange={(e) => setD({ ...d, brk: e.target.value.replace(/\D/g, "") })} error={p.err || err || undefined} />
      </div>
    </Sheet>
  );
}
