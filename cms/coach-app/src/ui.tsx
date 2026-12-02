import type { ReactNode } from "react";
import { Host, Column, Text, ScrollView } from "@expo/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { hourLabel } from "@pm/shared";
import type { CoachBooking } from "./coachBookings";

export const ACCENT = "#0a7d4f";
export const when = (b: { date: string; hour: number; hours: number }) =>
  `${new Date(`${b.date}T00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric" })}, ${hourLabel(b.hour)}–${hourLabel(b.hour + b.hours)}`;

/** Screen frame: safe area, big title, scrolling column. */
export function Screen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: "#fff" }}>
      <Host style={{ flex: 1 }}>
        <ScrollView>
          <Column spacing={12} style={{ padding: 20 }}>
            <Text textStyle={{ fontSize: 28, fontWeight: "700" }}>{title}</Text>
            {children}
          </Column>
        </ScrollView>
      </Host>
    </SafeAreaView>
  );
}

export function SessionCard({ b }: { b: CoachBooking }) {
  return (
    <Column spacing={2} style={{ padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#e3e3e3" }}>
      <Text textStyle={{ fontSize: 17, fontWeight: "600" }}>{b.clientName}</Text>
      <Text textStyle={{ fontSize: 15, color: "#555" }}>{`${when(b)} · Court ${b.court}`}</Text>
      <Text textStyle={{ fontSize: 14, color: "#555" }}>{b.product}</Text>
    </Column>
  );
}
