import { useState } from "react";
import { Alert } from "react-native";
import { Button, Column, Row, Text } from "@expo/ui";
import { copyFee, isoPlus, peso, todayISO } from "@pm/shared";
import { useCoach } from "@/CoachContext";
import { answerAsCoach, useCoachBookings, type CoachBooking } from "@/coachBookings";
import { Screen, when } from "@/ui";

export default function Requests() {
  const { tenant, coachId, name } = useCoach();
  const { rows, loading } = useCoachBookings(tenant, coachId, isoPlus(todayISO(), -14));
  const [busy, setBusy] = useState<string | null>(null);
  const pending = rows.filter((b) => b.coachStatus === "pending").sort((a, b) => (a.date + a.hour).localeCompare(b.date + b.hour));

  async function answer(b: CoachBooking, accept: boolean) {
    setBusy(b.id);
    try {
      const r = await answerAsCoach(tenant, b.id, accept, null, name);
      if (r === "already") Alert.alert("Already answered", "The venue answered this one.");
    } catch { Alert.alert("Couldn't save", "Check your connection and try again."); }
    setBusy(null);
  }
  const decline = (b: CoachBooking) => Alert.alert(`Decline ${b.clientName}?`, `${when(b)}. The venue will contact the customer.`, [{ text: "Keep request" }, { text: "Decline", style: "destructive", onPress: () => void answer(b, false) }]);

  return (
    <Screen title="Requests">
      {!pending.length ? <Text textStyle={{ color: "#555" }}>{loading ? "Loading…" : "No requests waiting."}</Text> : null}
      {pending.map((b) => (
        <Column key={b.id} spacing={6} style={{ padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#e3e3e3" }}>
          <Text textStyle={{ fontSize: 17, fontWeight: "600" }}>{b.clientName}</Text>
          <Text textStyle={{ fontSize: 15 }}>{`${when(b)} · Court ${b.court}`}</Text>
          <Text textStyle={{ fontSize: 14, color: "#555" }}>{`${b.product}, ${b.hours} hr${b.hours > 1 ? "s" : ""}${b.note ? ` · ${b.note}` : ""}`}</Text>
          <Text textStyle={{ fontSize: 15, fontWeight: "600" }}>{`You earn ${peso(copyFee(b))}`}</Text>
          <Row spacing={10}>
            <Button variant="outlined" disabled={!!busy} onPress={() => decline(b)}>Decline</Button>
            <Button disabled={!!busy} onPress={() => void answer(b, true)}>{busy === b.id ? "Saving…" : "Accept"}</Button>
          </Row>
        </Column>))}
    </Screen>
  );
}
