/** Accounts (customers), credit limits and settlements — same rules as V1. */
export interface Account {
  id: string; name: string; nickname?: string | null; reclubName?: string | null; reclubHandle?: string | null;
  phone?: string | null; email?: string | null; duprId?: string | null; level?: string | null; pref?: "same" | "near" | "any";
  balance?: number; creditLimit?: number; credit?: number; active?: boolean; avatar?: string | null;
  isMember?: boolean; memberId?: string; memberNo?: number; planId?: string; planName?: string; expiresOn?: string | null; memberStart?: string;
  /** Loyalty stamps already turned into vouchers. */
  loyaltyUsed?: number;
  /** Added at checkout with only a name and phone. Can't charge or carry a credit limit until edited into a full account. */
  light?: boolean;
  /** Where they heard about the venue (CUSTOMER_SOURCES). */
  source?: string | null;
  /** Filled in by the player on the public sign-up page. */
  signup?: boolean;
  /** Agreed to marketing emails (opt-in, never pre-ticked); `marketingAt` is when they last chose. */
  marketingOptIn?: boolean; marketingAt?: unknown;
  /** A cashier said this is the same person as that account; a manager merges them. */
  sameAs?: string | null;
  /** Accounts staff said are a different person, so the same-person hint stays quiet. */
  notSameAs?: string[];
}

/** Levels with V1 colors: [name, short, rank, background, text]. */
export const LEVELS: [string, string, number, string, string][] = [
  ["Beginner", "B", 1, "#ffffff", "#1f2937"], ["Novice", "N", 2, "#2f80ed", "#ffffff"], ["Low Intermediate", "LI", 3, "#f5c400", "#1f2937"],
  ["High Intermediate", "HI", 4, "#ff6600", "#ffffff"], ["Advanced", "A", 5, "#d62828", "#ffffff"],
];
export const LEVEL_HELP: Record<string, string> = {
  Beginner: "Learning rules and basic strokes.", Novice: "Consistent serves and rallies, learning dinks.", "Low Intermediate": "Dinks and drops, developing strategy.",
  "High Intermediate": "Reliable dinks, drops, resets and strategy.", Advanced: "Fast, controlled play with strong shot variety.",
};
export const PLAY_PREFS: ["same" | "near" | "any", string, string][] = [
  ["same", "Same level only", "Plays only with players at the same level. Fairest games, but may wait longer."],
  ["near", "Within 1 level", "Can play with players one level above or below. Fair games with shorter waits."],
  ["any", "Anyone", "Plays with any level. Shortest wait."],
];

export function creditCheck(balance: number, limit: number, due: number) {
  const after = balance + due;
  return { after, over: Math.max(0, after - limit), pct: limit ? Math.min(100, Math.round((after / limit) * 100)) : 0 };
}

/** Splits a payment over charged orders, oldest first (`t` = creation time). */
export function allocateSettlement(orders: { id: string; balanceDue: number; t: number }[], amount: number) {
  let rem = amount;
  const out: { orderId: string; amount: number; full: boolean; balanceDue: number }[] = [];
  for (const o of [...orders].sort((a, b) => a.t - b.t)) {
    if (rem <= 0) break;
    const x = Math.min(rem, o.balanceDue);
    if (x <= 0) continue;
    rem -= x;
    out.push({ orderId: o.id, amount: x, full: x === o.balanceDue, balanceDue: o.balanceDue });
  }
  return out;
}

export const settleError = (amount: number, balance: number) =>
  !(amount > 0) ? "Enter the amount received." : amount > balance ? "The amount can't exceed the balance." : null;

const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");
/** Type-ahead over name, nickname, Reclub name/handle and phone. Starts-with matches rank first. */
export function searchAccounts<T extends Pick<Account, "name" | "nickname" | "reclubName" | "reclubHandle" | "phone">>(list: T[], q: string, max = 8): T[] {
  const t = q.trim().toLowerCase().replace(/^@/, "");
  if (!t) return [];
  const d = digits(t);
  const scored = list.flatMap((c) => {
    const fields = [c.name, c.nickname, c.reclubName, c.reclubHandle].filter(Boolean).map((x) => x!.toLowerCase());
    const words = fields.flatMap((f) => f.split(/\s+/));
    if (fields.some((f) => f.startsWith(t))) return [{ c, s: 0 }];
    if (words.some((w) => w.startsWith(t))) return [{ c, s: 1 }];
    if (fields.some((f) => f.includes(t))) return [{ c, s: 2 }];
    if (d.length >= 4 && digits(c.phone).includes(d)) return [{ c, s: 3 }];
    return [];
  });
  return scored.sort((a, b) => a.s - b.s || a.c.name.localeCompare(b.c.name)).slice(0, max).map((x) => x.c);
}
