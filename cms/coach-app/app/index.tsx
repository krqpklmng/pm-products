import { Redirect } from "expo-router";
import { Host, Text, Column, Button } from "@expo/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession, signOutNow } from "@/session";
import { coachGuard } from "@/coachGuard";

/** Entry: signed-out → login, a coach of any venue → tabs, anything else → a message with Sign out. */
export default function Entry() {
  const s = useSession();
  const g = coachGuard(s, "");
  if (g === "signed-out") return <Redirect href="/login" />;
  if (g === "ready") return <Redirect href="/(tabs)" />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fff", justifyContent: "center", padding: 24 }}>
      <Host matchContents>
        <Column spacing={12}>
          <Text textStyle={{ fontSize: 20, fontWeight: "600" }}>{g === "loading" ? "Opening your schedule…" : "This login isn't a coach"}</Text>
          {g === "loading" ? null : <Text textStyle={{ color: "#555" }}>Ask the venue to add you as a coach, or sign in with your coach email.</Text>}
          {g === "loading" ? null : <Button variant="outlined" onPress={() => void signOutNow()}>Sign out</Button>}
        </Column>
      </Host>
    </SafeAreaView>
  );
}
