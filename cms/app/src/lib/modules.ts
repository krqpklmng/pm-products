import { moduleState } from "@pm/shared";
import { useSession } from "@/stores/session";
import { useLive } from "@/data/live";

/** True when a module is licensed and not expired. */
export function useModuleActive(mod: string) {
  const license = useSession((s) => s.license);
  const now = useSession((s) => s.now);
  return moduleState(license, mod, now) === "active";
}
/** The Open Play report reads Open Play and queue data, so it needs both modules (expired is fine, it only reads). */
export function useOpReportOn() {
  const license = useSession((s) => s.license), now = useSession((s) => s.now);
  return moduleState(license, "openPlay", now) !== "absent" && moduleState(license, "queuing", now) !== "absent";
}
/** Membership works when licensed AND switched on in Settings › Membership (like V1). */
export function useMembershipOn() {
  const lic = useModuleActive("membership");
  const on = useLive((s) => !!s.settings.membershipEnabled);
  return lic && on;
}
/** Loyalty Points works when licensed AND switched on in Settings › Loyalty Points. */
export function useLoyaltyOn() {
  const lic = useModuleActive("loyalty");
  const on = useLive((s) => !!s.settings.loyaltyEnabled);
  return lic && on;
}
/** Same, outside components. */
export function loyaltyOn() {
  const { license, now } = useSession.getState();
  return moduleState(license, "loyalty", now) === "active" && !!useLive.getState().settings.loyaltyEnabled;
}