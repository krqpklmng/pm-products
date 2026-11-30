import { useEffect, useState } from "react";
import { Outlet } from "react-router";
import { isManager } from "@pm/shared";
import { useSession } from "@/stores/session";
import { FullScreenMessage } from "@pm/ui";
import { Button } from "@pm/ui";
import { claimDevice, releaseDevice, resetDeviceClaim, useDevice } from "./deviceSession";

/** Blocks the app when the venue's simultaneous-device limit is reached. */
export function DeviceGate() {
  const { claims, signOut } = useSession();
  const st = useDevice();
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => { if (claims) void claimDevice(claims.t, () => void signOut()); }, [claims, signOut]);
  // A device that started offline claims its slot once it's back online.
  useEffect(() => {
    if (!claims || st.status !== "offline") return;
    const on = () => void claimDevice(claims.t, () => void signOut());
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [claims, st.status, signOut]);

  if (!claims) return null;
  if (st.status === "kicked")
    return <FullScreenMessage icon="devices_off" title="Signed out on this device">An admin signed this device out to free a slot. Sign in again when a slot is free.</FullScreenMessage>;
  if (st.status === "full") {
    const manager = isManager(claims.r);
    const retry = async () => { resetDeviceClaim(); await claimDevice(claims.t, () => void signOut()); };
    return (
      <FullScreenMessage icon="devices" title={`All ${st.limit} devices are in use`}>
        <p>Your plan allows {st.limit} devices at the same time.{manager ? " Sign one out to use this device." : " Ask an admin to sign one out, or close the app on another device."}</p>
        <ul className="mt-5 divide-y divide-border rounded-[var(--radius-card)] border border-line text-left">
          {st.devices.map((d) => (
            <li key={d.deviceId} className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-ink">{d.deviceLabel}</p>
                <p className="truncate text-[13px]">{d.userName || "Staff"}, since {new Date(d.startedAt).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" })}</p>
              </div>
              {manager ? (
                <Button variant="tinted" className="shrink-0 px-3 text-sm" busy={busy === d.deviceId}
                  onClick={async () => { setBusy(d.deviceId); try { await releaseDevice(d.deviceId); await retry(); } finally { setBusy(null); } }}>
                  Sign out device
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-center gap-3">
          <Button variant="tinted" onClick={() => void retry()}>Try again</Button>
          <Button variant="plain" onClick={() => void signOut()}>Sign out</Button>
        </div>
      </FullScreenMessage>
    );
  }
  return <Outlet />;
}
