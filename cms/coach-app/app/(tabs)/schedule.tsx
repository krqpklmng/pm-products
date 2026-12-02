import { Text } from "@expo/ui";
import { isoPlus, todayISO } from "@pm/shared";
import { useCoach } from "@/CoachContext";
import { useCoachBookings } from "@/coachBookings";
import { Screen, SessionCard } from "@/ui";

export default function Schedule() {
  const { tenant, coachId } = useCoach();
  const today = todayISO(), to = isoPlus(today, 30);
  const { rows, loading } = useCoachBookings(tenant, coachId, today);
  const up = rows.filter((b) => b.date <= to && b.coachStatus === "accepted").sort((a, b) => (a.date + String(a.hour).padStart(2, "0")).localeCompare(b.date + String(b.hour).padStart(2, "0")));
  return (
    <Screen title="Schedule">
      {!up.length ? <Text textStyle={{ color: "#555" }}>{loading ? "Loading…" : "Nothing booked in the next 30 days."}</Text> : null}
      {up.map((b) => <SessionCard key={b.id} b={b} />)}
    </Screen>
  );
}
