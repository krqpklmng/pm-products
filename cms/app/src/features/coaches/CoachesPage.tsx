import { useState } from "react";
import { Segmented } from "@pm/ui";
import { useCoachLevel } from "@/lib/useTab";
import { PayoutsView } from "./PayoutsView";
import { CoachListView } from "./CoachListView";
import { AvailabilityGrid } from "./AvailabilityGrid";
import { RequestsView } from "./RequestsView";
import { useWaitingForCoach } from "@/data/coachBookings";

type View = "avail" | "requests" | "payouts" | "coaches";

/** Admin › Coaches: availability week, requests waiting for a coach, weekly payouts and coach profiles. Each view has its own permission. */
export default function CoachesPage() {
  const lv = { avail: useCoachLevel("a_coach_avail"), requests: useCoachLevel("a_coach_req"), payouts: useCoachLevel("a_coach_pay"), coaches: useCoachLevel("a_coach_prof") };
  const waiting = useWaitingForCoach().rows.length;
  const views = ([["avail", "Availability"], ["requests", waiting ? `Requests (${waiting})` : "Requests"], ["payouts", "Payouts"], ["coaches", "Coaches"]] as [View, string][]).filter(([v]) => lv[v] !== "hide");
  const [pick, setView] = useState<View>("avail");
  const [calendarFor, setCalendarFor] = useState<string | null>(null);
  const view = views.some(([v]) => v === pick) ? pick : views[0]?.[0];
  if (!view) return <p className="p-6 text-muted">Your role can't open any Coaches view.</p>;
  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      {views.length > 1 ? <div className="mb-4"><Segmented label="Coaches view" value={view} onChange={setView} options={views} /></div> : null}
      {view === "avail" ? <AvailabilityGrid edit={lv.avail === "edit"} calendarFor={calendarFor} setCalendarFor={setCalendarFor} />
        : view === "requests" ? <RequestsView edit={lv.requests === "edit"} />
        : view === "payouts" ? <PayoutsView />
        : <CoachListView edit={lv.coaches === "edit"} onCalendar={(id) => { setCalendarFor(id); setView(lv.avail !== "hide" ? "avail" : "coaches"); }} />}
    </div>
  );
}
