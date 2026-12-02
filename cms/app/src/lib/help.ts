import type { TabKey } from "@pm/shared";
import { HELP_MAP } from "./helpMap.generated";

const MANUAL = "https://picklemanage.app/cms/manual";

/** Manual page for a tab, or null when the tab has no page (no "?" is shown then). */
export function helpUrl(tab: TabKey | undefined): string | null {
  const slug = tab ? HELP_MAP[tab] : undefined;
  return slug ? `${MANUAL}/${slug}/` : null;
}
