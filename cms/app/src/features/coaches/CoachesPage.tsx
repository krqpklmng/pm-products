import { useState } from "react";
import { Segmented } from "@pm/ui";
import { useTabLevel } from "@/lib/useTab";
import { PayoutsView } from "./PayoutsView";
import { CoachListView } from "./CoachListView";
import { AvailabilityGrid } from "./AvailabilityGrid";
import { RequestsView } from "./RequestsView";
import { useWaitingForCoach } from "@/data/coachBookings";

type View = "avail" | "requests" | "payouts" | "coaches";

/** Admin › Coaches: availability week, requests waiting for a coach, weekly payouts and coach profiles. */
export default function CoachesPage() {
  const edit = useTabLevel("a_coach") === "edit";
  const [view, setView] = useState<View>("avail");
  const [calendarFor, setCalendarFor] = useState<string | null>(null);
  const waiting = useWaitingForCoach().rows.length;
  return (
    <div className="mx-auto max-w-6xl px-5 py-5">
      <div className="mb-4"><Segmented label="Coaches view" value={view} onChange={setView} options={[["avail", "Availability"], ["requests", waiting ? `Requests (${waiting})` : "Requests"], ["payouts", "Payouts"], ["coaches", "Coaches"]]} /></div>
      {view === "avail" ? <AvailabilityGrid edit={edit} calendarFor={calendarFor} setCalendarFor={setCalendarFor} />
        : view === "requests" ? <RequestsView edit={edit} />
        : view === "payouts" ? <PayoutsView />
        : <CoachListView edit={edit} onCalendar={(id) => { setCalendarFor(id); setView("avail"); }} />}
    </div>
  );
}
