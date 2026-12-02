import { Column, Text } from "@expo/ui";
import { isoPlus, todayISO } from "@pm/shared";
import { useCoach } from "@/CoachContext";
import { useCoachBookings } from "@/coachBookings";
import { Screen, when } from "@/ui";

/** Your students: everyone you've coached in the last 90 days, with how many sessions and the next one. Built from your accepted bookings. */
export default function Students() {
  const { tenant, coachId } = useCoach();
  const today = todayISO();
  const { rows, loading } = useCoachBookings(tenant, coachId, isoPlus(today, -90));
  const by = new Map<string, { name: string; n: number; next?: (typeof rows)[number]; last?: (typeof rows)[number] }>();
  for (const b of rows.filter((x) => x.coachStatus === "accepted")) {
    const k = b.clientName.trim().toLowerCase(), s = by.get(k) ?? { name: b.clientName, n: 0 };
    s.n++;
    if (b.date >= today) { if (!s.next || (b.date + b.hour) < (s.next.date + s.next.hour)) s.next = b; } else if (!s.last || (b.date + b.hour) > (s.last.date + s.last.hour)) s.last = b;
    by.set(k, s);
  }
  const list = [...by.values()].sort((a, b) => b.n - a.n);
  return (
    <Screen title="Students">
      {!list.length ? <Text textStyle={{ color: "#555" }}>{loading ? "Loading…" : "No students yet."}</Text> : null}
      {list.map((s) => (
        <Column key={s.name} spacing={2} style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#e3e3e3" }}>
          <Text textStyle={{ fontSize: 16, fontWeight: "600" }}>{`${s.name} · ${s.n} session${s.n > 1 ? "s" : ""}`}</Text>
          <Text textStyle={{ fontSize: 13, color: "#555" }}>{s.next ? `Next: ${when(s.next)}` : s.last ? `Last: ${when(s.last)}` : ""}</Text>
        </Column>))}
    </Screen>
  );
}
