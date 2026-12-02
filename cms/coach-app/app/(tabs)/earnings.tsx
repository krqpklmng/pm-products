import { useState } from "react";
import { Button, Column, Row, Text } from "@expo/ui";
import { addDays, copyFee, hourLabel, mondayOf, peso, todayISO, weekOutlook } from "@pm/shared";
import { useCoach } from "@/CoachContext";
import { useCoachBookings } from "@/coachBookings";
import { useCoachEarnings, useVenueCharge } from "@/coachData";
import { Screen } from "@/ui";

const md = (d: string) => new Date(`${d}T00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" });
const wk = (a: string) => `${md(a)} – ${md(addDays(a, 6))}`;

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Column spacing={2} style={{ padding: 12, borderRadius: 14, backgroundColor: "#f4f4f4", width: "48%" }}>
      <Text textStyle={{ fontSize: 13, color: "#555" }}>{label}</Text>
      <Text textStyle={{ fontSize: 22, fontWeight: "600" }}>{value}</Text>
      <Text textStyle={{ fontSize: 12, color: "#555" }}>{sub}</Text>
    </Column>
  );
}

/** One week of earnings: sessions at the coach fee, the venue charge, what was paid and what is still coming. */
export default function Earnings() {
  const { tenant, coachId, coach } = useCoach();
  const [ws, setWs] = useState(mondayOf(todayISO()));
  const we = addDays(ws, 6);
  const { rows } = useCoachBookings(tenant, coachId, ws);
  const week = rows.filter((b) => b.date <= we);
  const done = week.filter((b) => b.coachStatus === "accepted").sort((a, b) => (a.date + a.hour).localeCompare(b.date + b.hour));
  const payouts = useCoachEarnings(tenant, coachId).filter((p) => p.status === "final");
  const o = weekOutlook(week, ws, useVenueCharge(tenant), coach.payRate);
  const mine = payouts.filter((p) => p.weekStart === ws), paid = mine.reduce((n, p) => n + p.paid, 0), owed = mine.reduce((n, p) => n + p.total, 0);
  const toCome = Math.max(0, o.net - paid);
  const inPayout = (d: string, h: number) => payouts.some((p) => p.sessions.some((s) => s.date === d && s.hour === h));
  return (
    <Screen title="Earnings">
      <Row spacing={8}>
        <Button variant="outlined" onPress={() => setWs(addDays(ws, -7))}>‹</Button>
        <Text textStyle={{ fontSize: 15, fontWeight: "600" }}>{wk(ws)}</Text>
        <Button variant="outlined" onPress={() => setWs(addDays(ws, 7))}>›</Button>
      </Row>
      <Row spacing={8}>
        <Kpi label="Sessions" value={String(done.length)} sub={`${done.reduce((n, b) => n + b.hours, 0)} hours`} />
        <Kpi label="You earned" value={peso(o.net)} sub={o.charge ? `${peso(o.fees)} fees − ${peso(o.charge)} venue charge` : "Coach fees"} />
      </Row>
      <Row spacing={8}>
        <Kpi label="Paid to you" value={peso(paid)} sub={mine.length ? (paid >= owed ? "Payout paid" : `Payout ${peso(owed)}`) : "No payout yet"} />
        <Kpi label="Still to receive" value={peso(toCome)} sub={toCome ? "Paid in a later payout" : "All paid"} />
      </Row>
      <Text textStyle={{ fontSize: 13, fontWeight: "600", color: "#555" }}>Sessions</Text>
      {!done.length ? <Text textStyle={{ color: "#555" }}>No sessions this week.</Text> : null}
      {done.map((b) => (
        <Column key={b.id} spacing={2} style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#e3e3e3" }}>
          <Text textStyle={{ fontSize: 16, fontWeight: "600" }}>{`${b.clientName} · ${peso(copyFee(b, coach.payRate))}`}</Text>
          <Text textStyle={{ fontSize: 13, color: "#555" }}>{`${md(b.date)}, ${hourLabel(b.hour)} · ${b.product} · ${inPayout(b.date, b.hour) ? "In a payout" : "Not yet"}`}</Text>
        </Column>))}
      <Text textStyle={{ fontSize: 13, fontWeight: "600", color: "#555" }}>Payouts</Text>
      {!payouts.length ? <Text textStyle={{ color: "#555" }}>No payouts yet. The venue pays out by week.</Text> : null}
      {payouts.sort((a, b) => b.weekStart.localeCompare(a.weekStart)).slice(0, 8).map((p) => (
        <Column key={p.weekStart + p.total} spacing={2} style={{ padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#e3e3e3" }}>
          <Text textStyle={{ fontSize: 16, fontWeight: "600" }}>{`${wk(p.weekStart)} · ${peso(p.total)}`}</Text>
          <Text textStyle={{ fontSize: 13, color: "#555" }}>{`${p.sessions.length} session${p.sessions.length === 1 ? "" : "s"} · ${p.paid >= p.total ? "Paid" : p.paid ? `${peso(p.paid)} paid` : "Not paid yet"}`}</Text>
        </Column>))}
    </Screen>
  );
}
