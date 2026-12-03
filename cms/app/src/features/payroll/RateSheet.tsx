import { useState } from "react";
import { peso, type PayMult, type PayRate } from "@pm/shared";
import { Button, Field, Sheet, toast } from "@pm/ui";
import { removePayRate, savePayRate } from "@/data/payroll";
import { fromCentavos, toCentavos } from "@/lib/money";
import { MULT_KEYS, multText, parseMult, type MultText, type PayPerson } from "./people";

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The nine multiplier inputs, 1 to 5 with 2 decimals. */
export function MultFields({ value, onChange, disabled }: { value: MultText; onChange: (v: MultText) => void; disabled?: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {MULT_KEYS.map(([k, label]) => {
        const n = Number(value[k]), bad = value[k] === "" || !(n >= 1 && n <= 5);
        return <Field key={k} label={label} inputMode="decimal" value={value[k]} disabled={disabled} error={bad ? "Enter 1 to 5." : undefined}
          onChange={(e) => onChange({ ...value, [k]: e.target.value.replace(/[^\d.]/g, "") })} onBlur={() => !bad && onChange({ ...value, [k]: n.toFixed(2) })} />;
      })}
    </div>
  );
}

export function RateSheet({ tenant, person, rate, venue, ro, onClose }: { tenant: string; person: PayPerson; rate: PayRate | undefined; venue: PayMult; ro: boolean; onClose: () => void }) {
  const [pesos, setPesos] = useState(rate ? fromCentavos(rate.rate) : "");
  const [rest, setRest] = useState<number[]>(rate?.restDays ?? []);
  const [own, setOwn] = useState(!!rate?.mult);
  const [m, setM] = useState<MultText>(multText(rate?.mult ?? venue));
  const [busy, setBusy] = useState(false);
  const c = toCentavos(pesos), badRate = !(c > 0), mult = own ? parseMult(m) : null;
  const first = person.name.split(" ")[0];

  async function run(job: () => Promise<void>, done: string) {
    setBusy(true);
    try { await job(); toast(done); onClose(); } catch (e) { toast(`Didn't save: ${(e as Error).message}`, "error"); setBusy(false); }
  }
  return (
    <Sheet open onClose={() => !busy && onClose()} title={`${person.name} · pay`} footer={
      <>
        {rate?.active && !ro ? <Button variant="danger" className="mr-auto" disabled={busy} onClick={() => confirm(`Remove ${person.name} from payroll? Past runs keep their pay.`) && void run(() => removePayRate(tenant, person.id), "Removed from payroll")}>Remove from payroll</Button> : null}
        <Button variant="plain" onClick={onClose} disabled={busy}>{ro ? "Close" : "Cancel"}</Button>
        {ro ? null : <Button busy={busy} disabled={badRate || (own && !mult)} onClick={() => void run(() => savePayRate(tenant, { personId: person.id, personKind: person.kind, personName: person.name, rate: c, restDays: rest, mult: own ? mult : null, active: true }), "Pay saved")}>Save</Button>}
      </>
    }>
      <div className="space-y-4">
        <Field label="Hourly rate (₱)" inputMode="decimal" value={pesos} disabled={ro} placeholder="0.00" onChange={(e) => setPesos(e.target.value.replace(/[^\d.]/g, ""))} error={pesos && badRate ? "Enter a rate above 0." : undefined} hint={c > 0 ? `${peso(c)} per hour` : undefined} />
        <div>
          <p className="mb-1.5 text-sm font-medium text-muted">Rest days</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Rest days">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = rest.includes(d);
              return <button key={d} type="button" aria-pressed={on} disabled={ro} onClick={() => setRest(on ? rest.filter((x) => x !== d) : [...rest, d].sort())}
                className={`min-h-11 min-w-12 rounded-full border px-3 text-sm font-medium ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-muted"}`}>{DAYS[d]}</button>;
            })}
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" role="switch" className="size-5 accent-[var(--color-accent)]" checked={!own} disabled={ro} onChange={(e) => setOwn(!e.target.checked)} />
          <span><b className="block text-sm">Use venue multipliers</b><span className="text-[13px] text-muted">Turn off to set {first}'s own</span></span>
        </label>
        {own ? <MultFields value={m} onChange={setM} disabled={ro} /> : null}
      </div>
    </Sheet>
  );
}
