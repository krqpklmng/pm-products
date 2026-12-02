import { useEffect } from "react";
import { Redirect, Tabs, useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import { useSession } from "@/session";
import { coachGuard } from "@/coachGuard";
import { CoachProvider } from "@/CoachContext";
import { registerForPush } from "@/push";
import { ACCENT } from "@/ui";

export default function TabsLayout() {
  const s = useSession();
  const g = coachGuard(s, ""), router = useRouter(), ready = g === "ready";
  useEffect(() => {
    if (!ready) return;
    void registerForPush();
    // tapping a request notification opens Requests
    const sub = Notifications.addNotificationResponseReceivedListener((r) => { if (r.notification.request.content.data?.screen === "requests") router.navigate("/requests"); });
    return () => sub.remove();
  }, [ready, router]);
  if (g === "loading") return null;
  if (g !== "ready") return <Redirect href="/" />;
  return (
    <CoachProvider tenant={s.claims!.t} coachId={s.coachId!}>
      <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: ACCENT, tabBarIcon: () => null, tabBarIconStyle: { display: "none" }, tabBarLabelStyle: { fontSize: 14, marginBottom: 12 } }}>
        <Tabs.Screen name="index" options={{ title: "Home" }} />
        <Tabs.Screen name="schedule" options={{ title: "Schedule" }} />
        <Tabs.Screen name="requests" options={{ title: "Requests" }} />
        <Tabs.Screen name="more" options={{ title: "More" }} />
        <Tabs.Screen name="earnings" options={{ href: null }} />
        <Tabs.Screen name="availability" options={{ href: null }} />
        <Tabs.Screen name="students" options={{ href: null }} />
      </Tabs>
    </CoachProvider>
  );
}
