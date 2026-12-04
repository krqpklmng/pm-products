import { moduleState, type LicenseMirror } from "./licensing";

/** Roles and the per-tab permission matrix (ported from V1 js/perms.js). */
export type Role = "cashier" | "stacker" | "coach" | "admin" | "owner" | "superadmin";
export type Level = "hide" | "view" | "edit";
export type Matrix = Partial<Record<string, Partial<Record<string, Level>>>>;

export const ROLES: [Role, string][] = [
  ["cashier", "Cashier"], ["stacker", "Stacker"], ["coach", "Coach"],
  ["admin", "Admin"], ["owner", "Owner"], ["superadmin", "Superadmin"],
];
export const roleName = (r: string) => ROLES.find((x) => x[0] === r)?.[1] ?? (r || "—");

/** [key, label, Material Symbols icon] */
export const POS_TABS = [
  ["pos", "Sales Record", "point_of_sale"],
  ["op", "Open Play", "sports_tennis"],
  ["qu", "Queuing", "format_list_numbered"],
  ["bk", "Court Bookings", "calendar_month"],
  ["acct", "Accounts", "groups"],
  ["ord", "Orders", "receipt_long"],
  ["vc", "Vouchers", "confirmation_number"],
  ["inv", "Inventory", "inventory_2"],
  ["cons", "Consignment", "storefront"],
  ["sched", "Schedule", "calendar_month"],
] as const;
export const ADMIN_TABS = [
  ["a_dash", "Dashboard", "space_dashboard"],
  ["a_an", "Analytics", "monitoring"],
  ["a_ord", "Orders", "receipt_long"],
  ["a_acct", "Accounts", "groups"],
  ["a_shift", "Shifts", "schedule"],
  ["a_inv", "Inventory", "inventory_2"],
  ["a_cons", "Consignment", "storefront"],
  ["a_coach", "Coaches", "sports"],
  ["a_exp", "Expenses", "payments"],
  ["a_pay", "Payroll", "request_quote"],
  ["a_led", "Ledger", "account_balance"],
  ["a_invr", "Investors", "handshake"],
  ["a_set", "General", "tune"],
  ["a_menu", "Menu", "restaurant_menu"],
  ["a_op", "Open Play", "sports_tennis"],
  ["a_mem", "Membership", "card_membership"],
  ["a_loy", "Loyalty Points", "loyalty"],
  ["a_payset", "Payroll", "request_quote"],
  ["a_staff", "Staff", "badge"],
  ["a_perm", "Permissions", "admin_panel_settings"],
  ["a_audit", "Audit log", "history"],
  ["a_data", "Data", "database"],
] as const;
export type PosTab = (typeof POS_TABS)[number][0];
export type AdminTab = (typeof ADMIN_TABS)[number][0];
export type TabKey = PosTab | AdminTab;
export const SETTINGS_TABS: AdminTab[] = ["a_set", "a_menu", "a_op", "a_mem", "a_loy", "a_payset", "a_staff", "a_perm", "a_audit", "a_data"];

/** Which licensed module each tab belongs to. */
export const TAB_MODULE: Record<TabKey, string> = {
  pos: "core", op: "openPlay", qu: "queuing", bk: "bookings", acct: "accounts", ord: "core", vc: "vouchers", inv: "inventory", cons: "consignment", sched: "core",
  a_dash: "core", a_an: "analytics", a_ord: "core", a_acct: "accounts", a_shift: "core", a_inv: "inventory", a_cons: "consignment",
  a_coach: "coaches", a_exp: "expenses", a_led: "ledger", a_invr: "investor", a_set: "core", a_menu: "core", a_op: "openPlay", a_mem: "membership", a_loy: "loyalty", a_pay: "payroll", a_payset: "payroll",
  a_staff: "core", a_perm: "core", a_audit: "core", a_data: "core",
};

/** Every module the POS knows, in display order (Licensing Console catalog seed). */
export const POS_MODULES = [
  ["core", "Core POS", "Sales, orders, shifts, menu, staff and settings", true],
  ["accounts", "Accounts & Charge", "Customer accounts, pay-later charges and settlements", false],
  ["membership", "Membership", "Member plans, Member IDs and member prices", false],
  ["loyalty", "Loyalty Points", "Open Play stamps that earn free vouchers", false],
  ["openPlay", "Open Play", "Reclub sync, payments and check-in", false],
  ["queuing", "Queuing", "Court queue and matchmaking", false],
  ["display", "TV display", "Queue display for a TV", false],
  ["bookings", "Court Bookings", "Court and coaching schedule", false],
  ["publicBooking", "Online booking page", "Customers request bookings online", false],
  ["vouchers", "Vouchers", "Free pass codes and logs", false],
  ["inventory", "Inventory", "Stock, restocks and suppliers", false],
  ["consignment", "Consignment", "Consigned items, consignor payouts and statements", false],
  ["coaches", "Coaches", "Coach sessions and weekly payouts", false],
  ["expenses", "Expenses", "Bills, recurring expenses and payments", false],
  ["payroll", "Payroll", "Hours, overtime, holiday pay and payslips", false],
  ["ledger", "Ledger", "Accounts, money movement and reimbursements", false],
  ["analytics", "Analytics", "Owner analytics and net worth", false],
  ["ownerAnalytics", "Business Owner analytics", "Profit, costs, goals and court use for the owner", false],
  ["investor", "Investors", "Investor module and the Investors analytics tab", false],
  ["growth", "Growth analytics", "Customers, pricing and growth findings", false],
] as const;

/** Modules that unlock a tab of the Analytics page. */
export const AN_MODULES = ["analytics", "ownerAnalytics", "investor", "growth"] as const;

const all = <K extends string>(keys: readonly K[], v: Level) => Object.fromEntries(keys.map((k) => [k, v])) as Record<K, Level>;
const P = POS_TABS.map((t) => t[0]);
const A = ADMIN_TABS.map((t) => t[0]);
export const DEFAULTS: Record<Role, Partial<Record<TabKey, Level>>> = {
  cashier: { ...all(P, "edit"), vc: "view", sched: "view", ...all(A, "hide") },
  stacker: { ...all(P, "hide"), op: "edit", qu: "edit", sched: "view", ...all(A, "hide") },
  coach: { ...all(P, "hide"), ...all(A, "hide") },
  admin: { ...all(P, "edit"), ...all(A, "hide"), a_dash: "edit", a_inv: "edit", a_cons: "edit", a_menu: "edit", a_ord: "edit", a_acct: "edit", a_shift: "edit", a_audit: "view", a_coach: "view", a_op: "edit", a_led: "view", a_invr: "view" },
  owner: { ...all(P, "edit"), ...all(A, "edit"), a_staff: "hide", a_perm: "hide", a_data: "hide" },
  superadmin: { ...all(P, "edit"), ...all(A, "edit") },
};

/** The Coaches page has four permissions of its own (not nav tabs): what a cashier runs day to day, and what only managers do. */
export const COACH_KEYS = [["a_coach_avail", "Availability"], ["a_coach_req", "Requests"], ["a_coach_pay", "Payouts"], ["a_coach_prof", "Coach profiles"]] as const;
export type CoachKey = (typeof COACH_KEYS)[number][0];
const allC = (v: Level) => Object.fromEntries(COACH_KEYS.map(([k]) => [k, v])) as Record<CoachKey, Level>;
export const COACH_DEFAULTS: Record<Role, Record<CoachKey, Level>> = {
  cashier: { a_coach_avail: "edit", a_coach_req: "edit", a_coach_pay: "hide", a_coach_prof: "hide" },
  stacker: allC("hide"), coach: allC("hide"), admin: allC("edit"), owner: allC("edit"), superadmin: allC("edit"),
};

/** Permission-matrix level only (no licensing). Superadmin always edit. */
export function perm(matrix: Matrix | undefined, role: string, key: string): Level {
  if (role === "superadmin") return "edit";
  return matrix?.[role]?.[key] ?? DEFAULTS[role as Role]?.[key as TabKey] ?? "hide";
}

const RANK: Record<Level, number> = { hide: 0, view: 1, edit: 2 };
const maxLevel = (a: Level, b: Level): Level => (RANK[b] > RANK[a] ? b : a);

/** A coach permission: its saved value, else the higher of the old Coaches level and the default (no one loses access in the split). */
export function coachPerm(matrix: Matrix | undefined, role: string, key: CoachKey): Level {
  if (role === "superadmin") return "edit";
  const saved = matrix?.[role]?.[key];
  if (saved) return saved;
  return maxLevel(matrix?.[role]?.a_coach ?? "hide", COACH_DEFAULTS[role as Role]?.[key] ?? "hide");
}

/** Final level for a tab = permission level, capped by the module's license state. */
/** Tabs unlocked by any one of several modules. */
export const TAB_ANY: Partial<Record<TabKey, readonly string[]>> = { a_an: AN_MODULES };
type ModSt = "active" | "readonly" | "absent";
const ST_RANK: Record<ModSt, number> = { absent: 0, readonly: 1, active: 2 };
const bestState = (L: readonly string[], f: (m: string) => ModSt): ModSt => L.map(f).reduce<ModSt>((a, b) => (ST_RANK[b] > ST_RANK[a] ? b : a), "absent");

export function access(tab: TabKey, role: string, matrix: Matrix | undefined, license: LicenseMirror | null | undefined, nowMs: number): Level {
  if (tab === "a_coach") return COACH_KEYS.map(([k]) => coachAccess(k, role, matrix, license, nowMs)).reduce<Level>(maxLevel, "hide");
  if (tab === "a_cons" && !isManager(role)) return "hide"; // managers only, whatever the matrix says
  const any = TAB_ANY[tab], st = any ? bestState(any, (m) => moduleState(license, m, nowMs)) : moduleState(license, TAB_MODULE[tab], nowMs);
  if (st === "absent") return "hide";
  const p = perm(matrix, role, tab);
  return st === "readonly" && RANK[p] > RANK.view ? "view" : p;
}

/** A coach permission capped by the Coaches module's license state. */
export function coachAccess(key: CoachKey, role: string, matrix: Matrix | undefined, license: LicenseMirror | null | undefined, nowMs: number): Level {
  const st = moduleState(license, "coaches", nowMs);
  if (st === "absent") return "hide";
  const p = coachPerm(matrix, role, key);
  return st === "readonly" && RANK[p] > RANK.view ? "view" : p;
}

/** Views of the Analytics page, in order, each shown only when its module is present (expired still shows, read-only). */
export type AnView = "overview" | "openplay" | "owner" | "investors" | "growth";
export function anViews(state: (mod: string) => ModSt): AnView[] {
  const has = (m: string) => state(m) !== "absent";
  const on: [AnView, boolean][] = [["overview", has("analytics")], ["openplay", has("openPlay") && has("queuing")], ["owner", has("ownerAnalytics")], ["investors", has("investor")], ["growth", has("growth")]];
  return on.filter(([, x]) => x).map(([v]) => v);
}

export const isManager = (role: string) => ["admin", "owner", "superadmin"].includes(role);
