import { useState } from "react";
import { query, where } from "firebase/firestore";
import { copyFee, hourLabel, isoPlus, peso, todayISO, type CoachProfile } from "@pm/shared";
import { Button, Field, Icon, Sheet, toast } from "@pm/ui";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { answerAsCoach, useCoachBookings, type CoachBooking } from "@/data/coachBookings";

const when = (b: { date: string; hour: number; hours: number }) => `${new Date(`${b.date}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })}, ${hourLabel(b.hour)}–${hourLabel(b.hour + b.hours)}`;
/** How long a request has waited; "" under 5 minutes (shown as New). */
export const waited = (ms: number | undefined) => { if (!ms) return ""; const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 5 ? "" : m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} hr${m >= 90 ? "s" : ""}` : `${Math.round(m / 1440)} day${m >= 2160 ? "s" : ""}`; };

export function usePendingCount(coachId: string) {
  const t = useLive((s) => s.tenant);
  return useLiveQuery<{ coachStatus: string }>(t ? query(col(t, "coachBookings"), where("coachId", "==", coachId), where("coachStatus", "==", "pending")) : null, [t, coachId]).rows.length;
}

/** The coach's requests: accept or decline; answered ones below with who answered. */
export function CoachRequests({ coach }: { coach: CoachProfile }) {
  const all = useCoachBookings(coach.id, isoPlus(todayISO(), -14));
  const [decline, setDecline] = useState<CoachBooking | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const pending = all.rows.filter((b) => b.coachStatus === "pending").sort((a, b) => (a.date + a.hour).localeCompare(b.date + b.hour));
  const answered = all.rows.filter((b) => b.coachStatus !== "pending" && b.answeredAt).sort((a, b) => (b.answeredAt?.toMillis() ?? 0) - (a.answeredAt?.toMillis() ?? 0)).slice(0, 10);
  async function accept(b: CoachBooking) {
    setBusy(b.id);
    try { const r = await answerAsCoach(b.id, true, null, coach.name); toast(r === "ok" ? `Accepted. ${b.clientName} is booked with you.` : "Already answered by the venue."); }
    catch { toast("Couldn't accept. Check your connection and try again.", "error"); }
    setBusy(null);
  }
  return (
    <div>
      <p className="mb-3 text-[15px] text-muted">Accept or decline. Staff can answer for you if you're away.</p>
      {pending.map((b) => (
        <article key={b.id} className="mb-2.5 rounded-[var(--radius-card)] border border-border p-4">
          <div className="flex items-center justify-between gap-2"><h2 className="text-[17px] font-semibold">{b.clientName}</h2>
            <span className={`rounded-md px-2 py-0.5 text-[12px] font-semibold ${Date.now() - (b.createdAt?.toMillis() ?? Date.now()) > 3 * 3600e3 ? "bg-[#fdf3e4] text-[#a15c04]" : "bg-[#e8f0fe] text-[#0a63f6]"}`}>{waited(b.createdAt?.toMillis()) ? `Waiting ${waited(b.createdAt?.toMillis())}` : "New"}</span></div>
          <dl className="my-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[15px]">
            <dt className="text-muted">When</dt><dd>{when(b)}</dd>
            <dt className="text-muted">Lesson</dt><dd>{b.product}, {b.hours} hr{b.hours > 1 ? "s" : ""}</dd>
            <dt className="text-muted">Court</dt><dd>Court {b.court}</dd>
            {b.note ? <><dt className="text-muted">Note</dt><dd>{b.note}</dd></> : null}
            <dt className="text-muted">You earn</dt><dd className="num font-semibold">{peso(copyFee(b, coach.payRate))}</dd>
          </dl>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="plain" className="!bg-[#fdecec] !text-danger" disabled={!!busy} onClick={() => setDecline(b)}>Decline</Button>
            <Button busy={busy === b.id} disabled={!!busy} onClick={() => void accept(b)}>Accept</Button>
          </div>
        </article>))}
      {!pending.length && !all.loading ? <p className="rounded-[var(--radius-card)] bg-bg p-6 text-center text-muted">No requests waiting. New bookings that need your answer show here.</p> : null}
      {answered.length ? <>
        <h2 className="mb-2 mt-6 px-1 text-[13px] font-semibold text-muted">Answered</h2>
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
          {answered.map((b) => <li key={b.id} className="flex items-center gap-3 px-4 py-3 text-[14px]">
            <Icon name={b.coachStatus === "accepted" ? "check_circle" : "cancel"} className={b.coachStatus === "accepted" ? "text-accent" : "text-muted"} />
            <span className="min-w-0 flex-1"><b className="block font-semibold">{b.clientName}</b>
              <span className="text-muted">{when(b)}. {b.coachStatus === "accepted" ? "Accepted" : "Declined"} by {b.answeredBy === "staff" ? `staff (${b.answeredByName ?? "venue"})` : b.answeredBy === "auto" ? "your automatic hours" : "you"}</span></span>
          </li>)}
        </ul></> : null}
      {decline ? <DeclineSheet b={decline} coach={coach} onClose={() => setDecline(null)} /> : null}
    </div>
  );
}

export function DeclineSheet({ b, coach, onClose }: { b: CoachBooking; coach: CoachProfile; onClose: () => void }) {
  const [reason, setReason] = useState(""), [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { const r = await answerAsCoach(b.id, false, reason.trim() || null, coach.name); toast(r === "ok" ? "Declined. The venue will contact the customer." : "Already answered by the venue."); onClose(); }
    catch { toast("Couldn't decline. Check your connection and try again.", "error"); }
    setBusy(false);
  }
  return (
    <Sheet open onClose={onClose} title={`Decline ${b.clientName}?`} footer={<><Button variant="plain" onClick={onClose}>Keep request</Button><Button variant="danger" busy={busy} onClick={() => void go()}>Decline</Button></>}>
      <p className="mb-4 text-[15px] text-muted">{when(b)}, Court {b.court}. The venue contacts the customer and may book them with another coach.</p>
      <Field label="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Out of town that day" maxLength={120} hint="Staff see this when they contact the customer." />
    </Sheet>
  );
}
