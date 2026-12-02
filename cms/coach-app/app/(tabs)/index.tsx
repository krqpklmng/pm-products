import { Text } from "@expo/ui";
import { todayISO } from "@pm/shared";
import { useCoach } from "@/CoachContext";
import { useCoachBookings } from "@/coachBookings";
import { Screen, SessionCard } from "@/ui";

export default function Home() {
  const { tenant, coachId, name } = useCoach();
  const today = todayISO();
  const { rows, loading } = useCoachBookings(tenant, coachId, today);
  const mine = rows.filter((b) => b.date === today && b.coachStatus === "accepted");
  return (
    <Screen title={`Hello, ${/^coach\s/i.test(name) ? name : `Coach ${name}`}`}>
      <Text textStyle={{ fontSize: 15, color: "#555" }}>{loading ? "Loading…" : mine.length ? `${mine.length} session${mine.length > 1 ? "s" : ""} today` : "No sessions today."}</Text>
      {mine.map((b) => <SessionCard key={b.id} b={b} />)}
    </Screen>
  );
}
