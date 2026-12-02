import { useEffect, useMemo, useState } from "react";
import { minLabel, overlapsOf, repeatDates, timeError, timeOptions, MAX_REPEAT_WEEKS, type DutyRole, type RosterShift } from "@pm/shared";
import { Button, Field, Select, Sheet, toast } from "@pm/ui";
import { deleteShifts, groupShifts, saveShifts, updateShifts, usePeople } from "@/data/roster";
import { longDate, NO_ROLE } from "./Grids";

export type ShiftMode = { kind: "new"; date: string; personId?: string } | { kind: "edit"; shift: RosterShift };
type Scope = "one" | "following" | "all";
const DAYS = ["S", "M", "T", "W", "T", "F", "S"];
const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();

/** Add one shift or a repeating run, or edit/delete one (or its repeat group). Overlaps warn but never block. */
export function ShiftSheet({ mode, onClose, roles, shifts, hours }: { mode: ShiftMode; onClose: () => void; roles: DutyRole[]; shifts: RosterShift[]; hours: { open: number; close: number } }) {
  const edit = mode.kind === "edit" ? mode.shift : null;
  const people = usePeople();
  const opts = timeOptions(hours.open, hours.close);
  const [personId, setPersonId] = useState(edit?.personId ?? (mode.kind === "new" ? mode.personId : "") ?? "");
  const [date, setDate] = useState(edit?.date ?? (mode.kind === "new" ? mode.date : ""));
  const [from, setFrom] = useState(edit?.from ?? hours.open * 60);
  const [to, setTo] = useState(edit?.to ?? Math.min(hours.open * 60 + 480, hours.close * 60));
  const [roleId, setRoleId] = useState<string | null>(edit?.roleId ?? null);
  const [repeat, setRepeat] = useState(false);
  const [days, setDays] = useState<number[]>(date ? [dow(date)] : []);
  const [weeks, setWeeks] = useState(4);
  const [scope, setScope] = useState<Scope>("one");
  const [group, setGroup] = useState<RosterShift[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (edit?.groupId) groupShifts(edit.groupId).then(setGroup).catch(() => setGroup([])); }, [edit?.groupId]); // eslint-disable-line react-hooks/exhaustive-deps

  const person = people.find((p) => p.id === personId) ?? (edit && edit.personId === personId ? { id: edit.personId, name: edit.personName, kind: edit.personKind } : null);
  const dates = useMemo(() => (edit ? [date] : repeat ? repeatDates(date, days, weeks) : date ? [date] : []), [edit, repeat, date, days, weeks]);
  const terr = timeError(from, to, hours.open, hours.close);
  const clash = personId ? dates.flatMap((d) => overlapsOf(shifts, { id: edit?.id, personId, date: d, from, to })) : [];
  const target = scope === "one" || !edit ? [] : group.filter((s) => scope === "all" || s.date >= edit.date);
  const ok = !!person && !!date && !terr && dates.length > 0 && !busy;

  const run = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try { await fn(); toast(done); onClose(); } catch { toast("Couldn't save. Check your connection and try again.", "error"); setBusy(false); }
  };
  const save = () => {
    if (!person) return;
    const who = { personId: person.id, personName: person.name, personKind: person.kind };
    if (!edit) {
      const groupId = dates.length > 1 ? crypto.randomUUID() : null;
      return run(() => saveShifts(dates.map((d) => ({ ...who, date: d, from, to, roleId, groupId, note: null })), `Schedule: ${dates.length} shift${dates.length > 1 ? "s" : ""} for ${person.name} from ${dates[0]}`), `${dates.length} shift${dates.length > 1 ? "s" : ""} added`);
    }
    const ids = scope === "one" ? [edit.id] : target.map((s) => s.id);
    return run(() => updateShifts(ids, { ...who, from, to, roleId, ...(scope === "one" ? { date } : {}) }, `Schedule: ${ids.length} shift${ids.length > 1 ? "s" : ""} of ${person.name} changed`), "Shift saved");
  };
  const remove = () => {
    if (!edit) return;
    const ids = scope === "one" ? [edit.id] : target.map((s) => s.id);
    return run(() => deleteShifts(ids, `Schedule: ${ids.length} shift${ids.length > 1 ? "s" : ""} of ${edit.personName} deleted`), "Shift deleted");
  };

  return (
    <Sheet open onClose={onClose} title={edit ? "Edit shift" : "Add shift"}
      footer={<>{edit ? <Button variant="danger" className="mr-auto" busy={busy} onClick={remove}>Delete{scope === "one" ? "" : ` ${target.length}`}</Button> : null}<Button variant="plain" onClick={onClose}>Cancel</Button><Button disabled={!ok} busy={busy} onClick={save}>{edit ? "Save" : `Save ${dates.length} shift${dates.length === 1 ? "" : "s"}`}</Button></>}>
      <div className="space-y-4">
        <Select label="Who" value={personId} onChange={(e) => setPersonId(e.target.value)}>
          <option value="" disabled>Pick a person</option>
          {edit && !people.some((p) => p.id === edit.personId) ? <option value={edit.personId}>{edit.personName}</option> : null}
          {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sub})</option>)}
        </Select>
        {edit?.groupId ? (
          <div role="radiogroup" aria-label="Apply to" className="flex flex-wrap gap-2">
            {([["one", "This shift only"], ["following", "This and following"], ["all", "Whole group"]] as [Scope, string][]).map(([v, l]) => <button key={v} role="radio" aria-checked={scope === v} onClick={() => setScope(v)} className={`min-h-9 rounded-full px-3 text-sm font-medium ${scope === v ? "bg-ink text-white" : "bg-fill"}`}>{l}</button>)}
          </div>) : null}
        <Field label="Date" type="date" value={date} disabled={scope !== "one"} onChange={(e) => e.target.value && setDate(e.target.value)} hint={date ? longDate(date) : undefined} />
        <div className="grid grid-cols-2 gap-3">
          <Select label="Starts" value={from} onChange={(e) => setFrom(+e.target.value)}>{opts.slice(0, -1).map((m) => <option key={m} value={m}>{minLabel(m)}</option>)}</Select>
          <Select label="Ends" value={to} onChange={(e) => setTo(+e.target.value)}>{opts.slice(1).map((m) => <option key={m} value={m}>{minLabel(m)}</option>)}</Select>
        </div>
        {terr ? <p className="text-[13px] text-danger">{terr}</p> : null}
        <div>
          <span className="mb-1.5 block text-sm font-medium text-muted">Duty role (optional)</span>
          <div role="radiogroup" aria-label="Duty role" className="flex flex-wrap gap-2">
            {[{ id: null, name: "No role", color: NO_ROLE }, ...roles].map((r) => <button key={r.id ?? "none"} role="radio" aria-checked={roleId === r.id} onClick={() => setRoleId(r.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium" style={roleId === r.id ? { background: r.color, color: "#fff" } : { background: "var(--color-fill)" }}><i className="size-2.5 rounded-sm" style={{ background: roleId === r.id ? "#fff" : r.color }} />{r.name}</button>)}
          </div>
        </div>
        {clash.length ? <p className="rounded-xl bg-warn-soft px-3 py-2 text-[13.5px]" role="status">{person?.name} already has {clash.length === 1 ? `a shift ${minLabel(clash[0]!.from)} – ${minLabel(clash[0]!.to)}` : `${clash.length} overlapping shifts`} then. You can still save; they will overlap.</p> : null}
        {!edit ? (
          <div>
            <label className="flex min-h-11 items-center gap-2 font-medium"><input type="checkbox" checked={repeat} onChange={(e) => setRepeat(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />Repeat weekly</label>
            {repeat ? (
              <div className="mt-2 space-y-3">
                <div className="flex gap-1.5" role="group" aria-label="Weekdays">{DAYS.map((l, i) => <button key={i} aria-pressed={days.includes(i)} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])} className={`size-10 rounded-full text-sm font-medium ${days.includes(i) ? "bg-ink text-white" : "bg-fill"}`}>{l}</button>)}</div>
                <Select label="For how many weeks" value={weeks} onChange={(e) => setWeeks(+e.target.value)}>{Array.from({ length: MAX_REPEAT_WEEKS }, (_, i) => <option key={i} value={i + 1}>{i + 1} {i ? "weeks" : "week"}</option>)}</Select>
                <p className="rounded-xl bg-accent-soft px-3 py-2 text-[13.5px]" role="status">{dates.length ? `${dates.length} shifts, ${dates[0]} to ${dates.at(-1)}.` : "Pick at least one weekday that falls in these weeks."}</p>
              </div>) : null}
          </div>) : null}
      </div>
    </Sheet>
  );
}
