import { useState } from "react";
import { query, where } from "firebase/firestore";
import { hourLabel, isoPlus, todayISO } from "@pm/shared";
import { Button, toast } from "@pm/ui";
import { col, useLive } from "@/data/live";
import { useLiveQuery } from "@/data/useQuery";
import { answerForCoach, useWaitingForCoach, type CoachBooking } from "@/data/coachBookings";
import { waited } from "@/features/coach/CoachRequests";

const when = (b: { date: string; hour: number; hours: number }) => `${new Date(`${b.date}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })}, ${hourLabel(b.hour)}–${hourLabel(b.hour + b.hours)}`;

/** Coaches › Requests: coaching requests waiting for a coach, with Approve for coach; and recent declines to follow up. */
export function RequestsView({ edit }: { edit: boolean }) {
  const t = useLive((s) => s.tenant)!, coaches = useLive((s) => s.coaches);
  const wait = useWaitingForCoach();
  const declined = useLiveQuery<CoachBooking>(query(col(t, "coachBookings"), where("coachStatus", "==", "declined"), where("date", ">=", isoPlus(todayISO(), -1))), [t]);
  const [busy, setBusy] = useState<string | null>(null);
  const name = (id: string) => coaches.find((c) => c.id === id)?.name ?? "Coach";
  const L = [...wait.rows].sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0));
  async function go(b: CoachBooking, accept: boolean) {
    if (!accept && !confirm(`Mark ${b.clientName}'s request as declined by ${name(b.coachId)}? Then contact the customer and decline or move the booking in Court Bookings.`)) return;
    setBusy(b.id);
    try { const r = await answerForCoach(b.id, accept, null, name(b.coachId)); toast(r === "already" ? "The coach already answered this one." : accept ? `Approved for ${name(b.coachId)}` : "Request declined"); }
    catch { toast("Couldn't save. Try again.", "error"); }
    setBusy(null);
  }
  return (
    <div>
      <h2 className="mb-2 px-1 text-[15px] font-semibold">Waiting for coach</h2>
      {L.length ? <ul className="grid overflow-hidden rounded-[var(--radius-card)] border border-border sm:grid-cols-2 lg:grid-cols-3">
        {L.map((b) => { const old = Date.now() - (b.createdAt?.toMillis() ?? Date.now()) > 3 * 3600e3; return (
          <li key={b.id} className="border-b border-line p-4 sm:border-r">
            <div className="flex items-start justify-between gap-2"><b className="font-semibold">{b.clientName}, {name(b.coachId)}</b>
              <span className={`shrink-0 rounded-md px-2 py-0.5 text-[12px] font-semibold ${old ? "bg-[#fdf3e4] text-[#a15c04]" : "bg-[#e8f0fe] text-[#0a63f6]"}`}>{waited(b.createdAt?.toMillis()) || "New"}</span></div>
            <p className="mt-0.5 text-[14px] text-muted">{when(b)}. {b.product}, Court {b.court}.{b.note ? ` ${b.note}` : ""}</p>
            {edit ? <div className="mt-3 flex gap-2"><Button className="min-h-10" busy={busy === b.id} disabled={!!busy} onClick={() => void go(b, true)}>Approve for coach</Button><Button variant="plain" className="min-h-10" disabled={!!busy} onClick={() => void go(b, false)}>Decline</Button></div> : null}
          </li>); })}
      </ul> : <p className="rounded-[var(--radius-card)] bg-bg p-6 text-center text-muted">{wait.loading ? "Loading requests…" : "No requests waiting. Coaches answer new requests on their phones."}</p>}
      <p className="mt-2 px-1 text-[13px] text-muted">Approving for a coach tells them it's booked and is saved in the audit log.</p>
      {declined.rows.length ? <>
        <h2 className="mb-2 mt-6 px-1 text-[15px] font-semibold">Declined, contact the customer</h2>
        <ul className="divide-y divide-line overflow-hidden rounded-[var(--radius-card)] border border-border">
          {declined.rows.map((b) => <li key={b.id} className="px-4 py-3 text-[14px]"><b className="font-semibold">{b.clientName}, {name(b.coachId)}</b>
            <span className="block text-muted">{when(b)}. Declined by {b.answeredBy === "staff" ? b.answeredByName ?? "staff" : name(b.coachId)}{b.declineReason ? `: ${b.declineReason}` : ""}. The time stays held. Contact the customer from Court Bookings, then decline the booking (refund any GCash payment) or book them with another coach.</span></li>)}
        </ul></> : null}
    </div>
  );
}
