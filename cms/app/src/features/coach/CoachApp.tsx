import { useEffect, useState } from "react";
import type { CoachProfile } from "@pm/shared";
import { FullScreenMessage, Icon } from "@pm/ui";
import { ref, useLive } from "@/data/live";
import { useLiveDoc } from "@/data/useQuery";
import { useCoachSeries } from "@/data/coachAvail";
import { useSession } from "@/stores/session";
import { AvailabilityCalendar } from "@/features/coaches/AvailabilityCalendar";
import { useBookingHours } from "@/features/coaches/AvailabilityGrid";
import { CoachSchedule } from "./CoachSchedule";
import { CoachRequests, usePendingCount } from "./CoachRequests";
import { CoachEarnings } from "./CoachEarnings";
import { CoachHome } from "./CoachHome";

type Tab = "home" | "schedule" | "requests" | "availability" | "earnings";
const TABS: [Tab, string, string][] = [["home", "Home", "home"], ["schedule", "Schedule", "calendar_today"], ["requests", "Requests", "inbox"], ["availability", "Availability", "event_available"], ["earnings", "Earnings", "payments"]];

/** The coach's phone view: Home, Schedule, Requests, Availability, Earnings. */
export function CoachApp({ tenant, coachId }: { tenant: string; coachId: string }) {
  const [tab, setTab] = useState<Tab>("home");
  const signOut = useSession((s) => s.signOut);
  useEffect(() => { if (!useLive.getState().tenant) useLive.setState({ tenant }); }, [tenant]);
  const t = useLive((s) => s.tenant);
  const prof = useLiveDoc<Omit<CoachProfile, "id">>(t ? ref(t, "coaches", coachId) : null, [t, coachId]);
  const series = useCoachSeries(t ? coachId : null);
  const hours = useBookingHours();
  const pending = usePendingCount(coachId);
  if (!t || prof.loading) return <FullScreenMessage icon="hourglass_top" title="Opening your schedule" />;
  if (!prof.data) return <FullScreenMessage icon="person_alert" title="Coach profile not found">Ask the venue to check your coach profile.<button onClick={() => void signOut()} className="mt-5 block w-full font-semibold text-accent">Sign out</button></FullScreenMessage>;
  const coach: CoachProfile = { ...prof.data, id: coachId };
  const title = TABS.find((x) => x[0] === tab)![1];
  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col bg-page">
      <header className="flex items-end justify-between px-5 pb-2 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <div><p className="text-[14px] text-muted">{tab === "home" ? new Date().toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" }) : coach.name}</p>
          <h1 className="text-[28px] font-bold tracking-[-0.02em]">{tab === "home" ? `Hello, ${/^coach\s/i.test(coach.name) ? coach.name : `Coach ${coach.name}`}` : title}</h1></div>
        <button onClick={() => { if (confirm("Sign out of your coach login?")) void signOut(); }} aria-label="Sign out" className="grid size-11 place-items-center rounded-full text-muted hover:bg-fill"><Icon name="logout" /></button>
      </header>
      <main className="flex-1 px-4 pb-28">
        {tab === "home" ? <CoachHome coach={coach} series={series.rows} onOpen={setTab} />
          : tab === "schedule" ? <CoachSchedule coach={coach} series={series.rows} />
          : tab === "requests" ? <CoachRequests coach={coach} />
          : tab === "availability" ? <AvailabilityCalendar coach={coach} series={series.rows} edit open={hours.open} close={hours.close} />
          : <CoachEarnings coach={coach} />}
      </main>
      <nav aria-label="Coach" className="fixed inset-x-0 bottom-0 mx-auto grid max-w-[480px] grid-cols-5 border-t border-line bg-surface px-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1.5">
        {TABS.map(([k, l, i]) => (
          <button key={k} onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined} className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === k ? "text-accent" : "text-muted"}`}>
            <Icon name={i} fill={tab === k} />{l}
            {k === "requests" && pending ? <span className="absolute left-[calc(50%+6px)] top-0 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger px-1 text-[11px] font-semibold text-white">{pending}</span> : null}
          </button>))}
      </nav>
    </div>
  );
}
