import { useState } from "react";
import { Alert } from "react-native";
import { Button, Column, Row, Text } from "@expo/ui";
import { addDays, hourLabel, rangesOn, todayISO, type AvailSeries } from "@pm/shared";
import { useCoach } from "@/CoachContext";
import { setDayException, useCoachSeries } from "@/coachData";
import { Screen } from "@/ui";

const label = (h: number) => (h === 24 ? "12 AM" : hourLabel(h));
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const long = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" });
const covering = (all: AvailSeries[], d: string) => all.filter((s) => d >= s.start && (!s.end || d <= s.end) && s.days.includes(new Date(`${d}T00:00`).getDay()));

/** Your hours: the next 14 days (mark a day off, or undo it) and your repeating schedules. Creating or editing a schedule is done by the venue for now. */
export default function Availability() {
  const { tenant, coachId, coach } = useCoach();
  const { rows, loading } = useCoachSeries(tenant, coachId);
  const [busy, setBusy] = useState<string | null>(null);
  const today = todayISO();

  async function toggle(d: string, off: boolean) {
    setBusy(d);
    try { await setDayException(tenant, coach, rows, covering(rows, d), d, off ? null : { off: true }); }
    catch { Alert.alert("Couldn't save", "Check your connection and try again."); }
    setBusy(null);
  }
  const ask = (d: string, off: boolean) => off ? void toggle(d, true)
    : Alert.alert(`Day off on ${long(d)}?`, "Booked sessions stay. The venue will see a warning.", [{ text: "Cancel" }, { text: "Mark day off", style: "destructive", onPress: () => void toggle(d, false) }]);

  return (
    <Screen title="Availability">
      <Text textStyle={{ fontSize: 13, fontWeight: "600", color: "#555" }}>Next 14 days</Text>
      {!rows.length ? <Text textStyle={{ color: "#555" }}>{loading ? "Loading…" : "No hours set yet. Ask the venue to add your schedule."}</Text> : null}
      {rows.length ? Array.from({ length: 14 }, (_, i) => addDays(today, i)).map((d) => {
        const cov = covering(rows, d), r = rangesOn(rows, d), off = cov.length > 0 && !r.length;
        if (!cov.length) return null;
        return (
          <Row key={d} spacing={10} style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#e3e3e3" }}>
            <Column spacing={2}>
              <Text textStyle={{ fontSize: 16, fontWeight: "600" }}>{long(d)}</Text>
              <Text textStyle={{ fontSize: 13, color: "#555" }}>{off ? "Day off" : r.map((x) => `${label(x.from)}–${label(x.to)}`).join(" and ")}</Text>
            </Column>
            <Button variant="outlined" disabled={busy === d} onPress={() => ask(d, off)}>{off ? "Undo" : "Day off"}</Button>
          </Row>);
      }) : null}
      <Text textStyle={{ fontSize: 13, fontWeight: "600", color: "#555" }}>Repeating schedules</Text>
      {rows.map((s) => (
        <Column key={s.id} spacing={2} style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#e3e3e3" }}>
          <Text textStyle={{ fontSize: 16, fontWeight: "600" }}>{s.name ?? s.days.map((d) => DAYS[d]).join(", ")}</Text>
          <Text textStyle={{ fontSize: 13, color: "#555" }}>{`${s.days.map((d) => DAYS[d]).join(", ")}: ${s.ranges.map((x) => `${label(x.from)}–${label(x.to)}`).join(" and ")}`}</Text>
          <Text textStyle={{ fontSize: 13, color: "#555" }}>{s.autoAccept ? "Confirmed automatically" : "You confirm each booking"}</Text>
        </Column>))}
    </Screen>
  );
}
