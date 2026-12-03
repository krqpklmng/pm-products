import { access, ADMIN_TABS, POS_TABS, SETTINGS_TABS, type Claims, type LicenseMirror, type Matrix, type TabKey, type Level } from "@pm/shared";

export interface NavItem { key: TabKey; label: string; icon: string; path: string; level: Level; group: "pos" | "admin" | "settings" }

export function navItems(claims: Claims, license: LicenseMirror | null, matrix: Matrix | undefined, now: number): NavItem[] {
  const out: NavItem[] = [];
  for (const [key, label, icon] of POS_TABS) {
    const level = access(key, claims.r, matrix, license, now);
    if (level !== "hide") out.push({ key, label, icon, path: `/pos/${key}`, level, group: "pos" });
  }
  for (const [key, label, icon] of ADMIN_TABS) {
    const level = access(key, claims.r, matrix, license, now);
    if (level !== "hide") out.push({ key, label, icon, path: `/admin/${key}`, level, group: SETTINGS_TABS.includes(key) ? "settings" : "admin" });
  }
  return out;
}

export interface SettingsItem extends NavItem { danger?: boolean }
/** Boxes of the settings side menu. */
export const SETTINGS_GROUPS: TabKey[][] = [["a_set", "a_menu", "a_op", "a_mem", "a_loy", "a_payset"], ["a_staff", "a_perm", "a_audit"], ["a_data"]];
/** Settings pages. Data is two: Download data, and Delete data for owners. */
export function settingsNav(items: NavItem[], role: string): SettingsItem[] {
  return items.filter((i) => i.group === "settings").flatMap((i): SettingsItem[] => i.key !== "a_data" ? [i] : [
    { ...i, label: "Download data", icon: "download" },
    ...(["owner", "superadmin"].includes(role) ? [{ ...i, label: "Delete data", icon: "delete_forever", path: `${i.path}?delete`, danger: true }] : []),
  ]);
}
