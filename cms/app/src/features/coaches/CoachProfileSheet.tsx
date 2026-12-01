import { useState } from "react";
import { COACH_COLORS, peso, type AvailSeries, type CoachProfile } from "@pm/shared";
import { Button, Field, Select, Sheet, toast } from "@pm/ui";
import { ApiError } from "@/lib/api";
import { fromCentavos, toCentavos } from "@/lib/money";
import { coachErrorText, venueKeeps } from "@/data/coachText";
import { useLive } from "@/data/live";
import { createCoach, inviteCoach, linkCoachToLogin, saveCoach, sendCoachSetPassword, setCoachActive } from "@/data/coaches";

const errText = (e: unknown) => (e instanceof ApiError ? coachErrorText(e.code, e.data as { limit?: number }) : "No connection. Try again when you're online.");

/** Add a coach, or edit one: rates, booking switch, intro, login. Logins are created by the Worker (coach limit). */
export function CoachProfileSheet({ coach, series, staff, edit, onClose, onOpenCalendar }: {
  coach: CoachProfile | null; series: AvailSeries[]; staff: { id: string; name: string; role: string }[]; edit: boolean; onClose: () => void; onOpenCalendar?: () => void;
}) {
  const [name, setName] = useState(coach?.name ?? "");
  const [email, setEmail] = useState(coach?.email ?? "");
  const [client, setClient] = useState(coach ? fromCentavos(coach.clientRate) : "");
  const [pay, setPay] = useState(coach ? fromCentavos(coach.payRate) : "");
  const [intro, setIntro] = useState(coach?.intro ?? "");
  const [bookable, setBookable] = useState(coach?.bookable ?? false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const tenant = useLive((s) => s.tenant);
  const cr = toCentavos(client), pr = toCentavos(pay), ratesOk = Number.isFinite(cr) && Number.isFinite(pr);
  const keeps = ratesOk ? venueKeeps(cr, pr) : null;
  const noHours = !series.some((s) => !s.end || s.end >= new Date().toLocaleDateString("en-CA"));

  async function run(fn: () => Promise<unknown>, ok: string, close = true) {
    setBusy(true); setErr("");
    try { await fn(); toast(ok); if (close) onClose(); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  const valid = name.trim().length > 0 && ratesOk;

  if (!coach) {
    return (
      <Sheet open onClose={onClose} title="Add coach" footer={<><Button variant="plain" onClick={onClose}>Cancel</Button>
        <Button busy={busy} disabled={!valid} onClick={() => void run(() => createCoach({ name: name.trim(), email, clientRate: cr, payRate: pr, intro: intro.trim(), color: COACH_COLORS[Math.floor(Math.random() * COACH_COLORS.length)]! }), email.trim() ? `${name.trim()} added. Invite sent to ${email.trim()}.` : `${name.trim()} added`)}>Add coach</Button></>}>
        <div className="space-y-4">
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Coach Migs" />
          <Field label="Email (optional)" type="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} hint="We email a link so the coach sets their own password. Leave blank to add the login later." />
          <Rates client={client} pay={pay} setClient={setClient} setPay={setPay} keeps={keeps} />
          <Field label="Short intro (booking page)" value={intro} maxLength={140} onChange={(e) => setIntro(e.target.value)} placeholder="Beginners and dinking drills" />
          {err ? <p role="alert" className="text-sm text-danger">{err}</p> : null}
          <p className="text-[13px] text-muted">Customers can book the coach once their hours are set and you turn on booking.</p>
        </div>
      </Sheet>
    );
  }

  const changed = name.trim() !== coach.name || cr !== coach.clientRate || pr !== coach.payRate || intro.trim() !== coach.intro || bookable !== coach.bookable;
  return (
    <Sheet open onClose={onClose} title={coach.name} footer={!edit ? <Button onClick={onClose}>Close</Button> : <>
      <Button variant="plain" className="mr-auto" busy={busy} onClick={() => { if (coach.active || confirm(`Turn ${coach.name} back on?`)) void run(() => setCoachActive(coach, !coach.active, series), coach.active ? "Coach turned off" : "Coach turned on"); }}>{coach.active ? "Turn off coach" : "Turn on coach"}</Button>
      <Button variant="plain" onClick={onClose}>Cancel</Button>
      <Button busy={busy} disabled={!valid || !changed} onClick={() => void run(() => saveCoach(coach, { name: name.trim(), clientRate: cr, payRate: pr, intro: intro.trim(), bookable }, series), "Coach saved")}>Save</Button>
    </>}>
      <fieldset disabled={!edit} className="space-y-4">
        <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="flex min-h-11 items-center justify-between gap-3">
          <span>Customers can book this coach{noHours ? <span className="block text-[13px] text-warn">No hours set yet, so nobody can book them.</span> : null}</span>
          <input type="checkbox" role="switch" checked={bookable} onChange={(e) => setBookable(e.target.checked)} className="size-6 accent-[var(--color-accent)]" />
        </label>
        <Rates client={client} pay={pay} setClient={setClient} setPay={setPay} keeps={keeps} />
        <Field label="Short intro (booking page)" value={intro} maxLength={140} onChange={(e) => setIntro(e.target.value)} />
        {onOpenCalendar ? <div className="flex items-center justify-between gap-3"><span className="text-sm text-muted">{series.length} repeating {series.length === 1 ? "schedule" : "schedules"}</span><Button type="button" variant="tinted" onClick={onOpenCalendar}>Open calendar</Button></div> : null}
      </fieldset>
      <div className="mt-6 border-t border-line pt-4">
        <h3 className="mb-2 text-sm font-semibold">Login</h3>
        {coach.uid ? <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">{coach.email ? <>Signs in with <b className="text-ink">{coach.email}</b> at /{tenant}/coach</> : "Linked to a staff login."}</p>
          {coach.email && edit ? <Button variant="plain" busy={busy} onClick={() => void run(() => sendCoachSetPassword(coach.email), `Password link sent to ${coach.email}`, false)}>Resend link</Button> : null}
        </div> : edit ? <div className="space-y-3">
          <div className="flex items-end gap-2">
            <Field className="flex-1" label="Invite by email" type="email" inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button variant="tinted" busy={busy} disabled={!email.trim()} onClick={() => void run(() => inviteCoach(coach.id, email), `Invite sent to ${email.trim()}`)}>Send invite</Button>
          </div>
          {staff.length ? <div className="flex items-end gap-2">
            <Select className="flex-1" label="Or use a staff login (for staff who also coach)" value={link} onChange={(e) => setLink(e.target.value)}>
              <option value="">Pick a staff login</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Button variant="tinted" busy={busy} disabled={!link} onClick={() => void run(() => linkCoachToLogin(coach.id, link), "Login linked")}>Link</Button>
          </div> : null}
        </div> : <p className="text-sm text-muted">No login yet.</p>}
      </div>
      {err ? <p role="alert" className="mt-3 text-sm text-danger">{err}</p> : null}
    </Sheet>
  );
}

function Rates({ client, pay, setClient, setPay, keeps }: { client: string; pay: string; setClient: (v: string) => void; setPay: (v: string) => void; keeps: number | null }) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Client price per hour" inputMode="decimal" value={client} onChange={(e) => setClient(e.target.value)} placeholder="1000" />
        <Field label="Coach pay per hour" inputMode="decimal" value={pay} onChange={(e) => setPay(e.target.value)} placeholder="700" />
      </div>
      {keeps != null ? <div className="mt-2 flex justify-between rounded-[var(--radius-field)] bg-bg px-3.5 py-2.5 text-sm">
        <span className="text-muted">Venue keeps per hour</span><b className={`num ${keeps < 0 ? "text-danger" : ""}`}>{peso(keeps)}</b>
      </div> : null}
    </div>
  );
}
