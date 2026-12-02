import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { auth } from "./firebase";

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }) });

/** Asks permission, gets this phone's Expo push token and gives it to the Worker. Never throws: no push must not break the app. */
export async function registerForPush(): Promise<void> {
  try {
    if (!Device.isDevice) return;
    if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("requests", { name: "Coaching requests", importance: Notifications.AndroidImportance.HIGH });
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return;
    await fetch(`${process.env.EXPO_PUBLIC_API_BASE}/coach/push-token`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${idToken}` }, body: JSON.stringify({ token }) });
  } catch { /* no FCM set up yet, offline, or permission asked too early: try again next launch */ }
}
