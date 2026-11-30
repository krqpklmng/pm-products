import { access, type TabKey } from "@pm/shared";
import { useSession } from "@/stores/session";

/** "hide" | "view" | "edit" for a tab, from role + permission matrix + license. */
export function useTabLevel(tab: TabKey) {
  const { claims, matrix, license, now } = useSession();
  return claims ? access(tab, claims.r, matrix, license, now) : "hide";
}
