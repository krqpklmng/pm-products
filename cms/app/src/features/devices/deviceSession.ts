import { create } from "zustand";
import { initializeApp, getApps } from "firebase/app";
import { getAuth, signInWithCustomToken } from "firebase/auth";
import { getDatabase, onDisconnect, onValue, ref, type DatabaseReference } from "firebase/database";
import { licensingConfig } from "@/env";
import { api, ApiError } from "@/lib/api";
import { deviceId } from "@/lib/device";
import { onSignedOut } from "@/lib/signOutHooks";
export { deviceId };

export interface DeviceInUse { deviceId: string; deviceLabel: string; userName: string | null; startedAt: number }
type State =
  | { status: "idle" | "claiming" | "ok" | "skipped" | "offline" }
  | { status: "full"; limit: number; devices: DeviceInUse[] }
  | { status: "kicked" };

export const useDevice = create<State>(() => ({ status: "idle" }));

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const kind = /iPad/.test(ua) ? "iPad" : /iPhone/.test(ua) ? "iPhone" : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Android phone" : "Android tablet") : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows PC" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : /Firefox\//.test(ua) ? "Firefox" : "";
  return browser ? `${kind}, ${browser}` : kind;
}

/** Wait before taking a lost slot back, so a manager who freed it for another device gets it first. */
export const RECLAIM_MS = 4_000;
const RETRY_MS = 30_000;

let started = false;
let claiming = false;
let run = 0; // bumped on sign-out; async work from an older sign-in stops itself
let unwatch: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const requestSlot = () => api<{ token: string }>("/sessions/claim", { deviceId: deviceId(), deviceLabel: deviceLabel() });

/**
 * Takes a simultaneous-device slot. When the licensing project isn't configured the limit is skipped.
 * Network failures don't block selling: the device works offline and claims again when back online.
 */
export async function claimDevice(tenant: string, onKicked: () => void) {
  if (import.meta.env.MODE === "demo") return;
  if (!licensingConfig.apiKey || !licensingConfig.databaseURL) return useDevice.setState({ status: "skipped" });
  if (started || claiming) return;
  claiming = true;
  const my = run;
  useDevice.setState({ status: "claiming" });
  try {
    const { token } = await requestSlot();
    if (my !== run) return;
    const lic = getApps().find((a) => a.name === "licensing") ?? initializeApp(licensingConfig, "licensing");
    await signInWithCustomToken(getAuth(lic), token);
    if (my !== run) return;
    watchSlot(ref(getDatabase(lic), `sessions/${tenant}/pos/${deviceId()}`), onKicked);
    started = true;
    useDevice.setState({ status: "ok" });
  } catch (e) {
    if (my !== run) return;
    if (e instanceof ApiError && e.code === "device_limit") {
      const d = e.data as { limit: number; devices: DeviceInUse[] };
      useDevice.setState({ status: "full", limit: d.limit, devices: d.devices });
    } else {
      useDevice.setState({ status: "offline" }); // offline grace: keep working
    }
  } finally {
    if (my === run) claiming = false;
  }
}

/**
 * A missing slot does not mean an admin removed this device. After a refresh, a closed second tab or a dropped
 * connection, the server runs the OLD connection's onDisconnect and deletes the slot this page is using.
 * So take the slot back; only when it has gone to another device is this one signed out.
 */
function watchSlot(node: DatabaseReference, onKicked: () => void) {
  unwatch?.();
  clearTimeout(timer);
  const my = run;
  const reclaim = async () => {
    timer = undefined;
    try { await requestSlot(); }
    catch (e) {
      if (my !== run) return;
      if (e instanceof ApiError && e.code === "device_limit") { useDevice.setState({ status: "kicked" }); onKicked(); }
      else timer ??= setTimeout(() => void reclaim(), RETRY_MS);
    }
  };
  unwatch = onValue(node, (s) => {
    if (s.exists()) {
      clearTimeout(timer); timer = undefined;
      // onDisconnect fires only once, so it is set again each time the slot is (re)taken.
      onDisconnect(node).remove().catch(() => {});
    } else timer ??= setTimeout(() => void reclaim(), RECLAIM_MS);
  });
}

onSignedOut(() => {
  run++;
  started = claiming = false;
  unwatch?.(); unwatch = null;
  clearTimeout(timer); timer = undefined;
  useDevice.setState({ status: "idle" }, true);
});
export async function releaseDevice(id: string) {
  await api("/sessions/release", { deviceId: id });
}
export const resetDeviceClaim = () => { started = false; };
