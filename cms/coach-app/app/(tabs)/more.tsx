import { useRouter, type Href } from "expo-router";
import { Button, Text } from "@expo/ui";
import { useCoach } from "@/CoachContext";
import { signOutNow } from "@/session";
import { Screen } from "@/ui";

const LINKS: [string, Href][] = [["Earnings", "/earnings"], ["Availability", "/availability"], ["Students", "/students"]];

export default function More() {
  const { tenant, name } = useCoach();
  const router = useRouter();
  return (
    <Screen title="More">
      <Text textStyle={{ color: "#555" }}>{`${name} · venue ${tenant}`}</Text>
      {LINKS.map(([l, h]) => <Button key={l} variant="outlined" onPress={() => router.push(h)}>{l}</Button>)}
      <Button variant="text" onPress={() => void signOutNow()}>Sign out</Button>
    </Screen>
  );
}
