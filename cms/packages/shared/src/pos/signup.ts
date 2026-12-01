import { isMobile, normPhone } from "../customerMatch";
import type { Account } from "./accounts";

/** First-visit sign-up page (/{tenant}/join): what the player fills in, how it's checked, and the account it becomes. */
export interface SignupForm {
  name: string; nickname: string; phone: string; email: string; reclub: string; dupr: string;
  level: string | null; pref: "same" | "near" | "any"; source: string | null; marketing: boolean;
}
export const SIGNUP_FORM0: SignupForm = { name: "", nickname: "", phone: "", email: "", reclub: "", dupr: "", level: null, pref: "near", source: null, marketing: false };

/** settings/public.join: the venue's sign-up page and the details its privacy notice shows. */
export interface JoinSettings { on: boolean; address?: string | null; dpoName?: string | null; dpoEmail?: string | null; dpoPhone?: string | null; updatedOn?: string | null }

/** The account levels in the player's own words: [level, what it means]. */
export const SIGNUP_LEVEL_HELP: Record<string, string> = {
  Beginner: "I'm new to pickleball. Learning the rules and how to hit.",
  Novice: "I can serve and rally. Learning to dink.",
  "Low Intermediate": "I can dink and drop. Still working on strategy.",
  "High Intermediate": "I play with a game plan: dinks, drops and resets.",
  Advanced: "I play fast and in control, with lots of shot variety.",
};
/** "Plays with" in the player's own words: [value, label, what it means]. */
export const SIGNUP_PREFS: [SignupForm["pref"], string, string][] = [
  ["same", "Players at my level", "Fairest games, but you may wait a bit longer."],
  ["near", "A little above or below me", "Good, even games with a shorter wait."],
  ["any", "Anyone, I just want to play", "Shortest wait. Games may be mixed."],
];
/** How long sign-up details are kept after the last visit (shown in the privacy notice). */
export const RETENTION_MONTHS = 12;

export const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

export type SignupErrors = Partial<Record<"name" | "phone" | "email" | "contact", string>>;
/** Name is required, and a mobile or an email so staff can find the right person later. */
export function signupErrors(f: SignupForm): SignupErrors {
  const e: SignupErrors = {};
  if (!f.name.trim()) e.name = "Enter your name.";
  else if (f.name.trim().length > 80) e.name = "Use 80 characters or fewer.";
  if (f.phone.trim() && !isMobile(f.phone)) e.phone = "Enter an 11-digit mobile number, like 0917 123 4567.";
  if (f.email.trim() && !emailOk(f.email)) e.email = "Check the email address, like juan@gmail.com.";
  if (!f.phone.trim() && !f.email.trim()) e.contact = "Give us your mobile or email so we can find you at the counter.";
  return e;
}

const orNull = (s: string, max: number) => s.trim().slice(0, max) || null;
/** The new account's fields, without timestamps. A sign-up is a walk-in (`light`) account: no credit until staff edit it. */
export function signupFields(f: SignupForm) {
  return {
    name: f.name.trim().replace(/\s+/g, " ").slice(0, 80),
    nickname: orNull(f.nickname, 40),
    phone: orNull(f.phone, 20),
    email: f.email.trim() ? f.email.trim().toLowerCase().slice(0, 120) : null,
    reclubHandle: f.reclub.trim().replace(/^@/, "").toLowerCase().slice(0, 40) || null,
    duprId: orNull(f.dupr, 20),
    level: f.level, pref: f.pref, source: f.source,
    signup: true as const, light: true as const, balance: 0, creditLimit: 0, active: true as const,
    marketingOptIn: f.marketing,
  };
}

const nameKey = (s?: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9ñ ]/g, " ").replace(/\s+/g, " ").trim();
const mobileKey = (p?: string | null) => (p && isMobile(p) ? normPhone(p) : "");

/** Why two accounts may be the same person, or null. */
export function sameReason(a: Pick<Account, "name" | "reclubName" | "reclubHandle" | "phone" | "email">, b: Pick<Account, "name" | "reclubName" | "reclubHandle" | "phone" | "email">): "mobile" | "email" | "Reclub ID" | "name" | null {
  if (mobileKey(a.phone) && mobileKey(a.phone) === mobileKey(b.phone)) return "mobile";
  if (a.email && b.email && a.email.trim().toLowerCase() === b.email.trim().toLowerCase()) return "email";
  if (a.reclubHandle && a.reclubHandle === b.reclubHandle) return "Reclub ID";
  const an = [nameKey(a.name), nameKey(a.reclubName)].filter(Boolean), bn = [nameKey(b.name), nameKey(b.reclubName)].filter(Boolean);
  return an.some((x) => bn.includes(x)) ? "name" : null;
}

/** Other accounts that may be the same person as `a`, when one of the two came from the sign-up page. Older (non-sign-up) accounts first, at most 3. */
export function sameAsCandidates(a: Account, list: Account[]): { account: Account; reason: NonNullable<ReturnType<typeof sameReason>> }[] {
  return list
    .filter((b) => b.id !== a.id && b.active !== false && (a.signup || b.signup) && !(a.notSameAs ?? []).includes(b.id) && !(b.notSameAs ?? []).includes(a.id))
    .flatMap((b) => { const reason = sameReason(a, b); return reason ? [{ account: b, reason }] : []; })
    .sort((x, y) => Number(!!x.account.signup) - Number(!!y.account.signup) || x.account.name.localeCompare(y.account.name))
    .slice(0, 3);
}

/** Pairs a cashier marked as the same person, waiting for a manager to merge: [the account to keep, the sign-up]. */
export function toMerge(list: Account[]): [Account, Account][] {
  return list.flatMap((s) => {
    const keep = s.sameAs ? list.find((c) => c.id === s.sameAs && c.active !== false) : undefined;
    return keep ? [[keep, s] as [Account, Account]] : [];
  });
}
