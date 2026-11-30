/** Find a customer at checkout by phone or name. */
export const CUSTOMER_SOURCES = ["Friend", "Facebook", "Instagram", "TikTok", "Reclub", "Walked by", "Event", "Other"] as const;
export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];

/** Digits only, without the country code or leading 0: "+63 917-123 4567", "0917 123 4567" and "9171234567" all give "9171234567". */
export function normPhone(p: string): string {
  const d = p.replace(/\D/g, "");
  return d.length === 12 && d.startsWith("63") ? d.slice(2) : d.length === 11 && d.startsWith("0") ? d.slice(1) : d;
}

/** A full PH mobile: 10 digits starting with 9 once normalized ("0917 123 456" is one digit short). */
export const isMobile = (p: string) => /^9\d{9}$/.test(normPhone(p));

/** A 10-digit phone gives `exact`, the active account with that number. Otherwise up to 6 accounts whose name has every word typed. */
export function matchCustomer(q: string, list: { id: string; name: string; phone?: string | null; active?: boolean }[]): { exact: string | null; options: string[] } {
  const t = q.trim();
  if (!t) return { exact: null, options: [] };
  const p = normPhone(t);
  if (isMobile(t) && /^[\d\s+()-]+$/.test(t)) return { exact: list.find((c) => c.active !== false && c.phone && normPhone(c.phone) === p)?.id ?? null, options: [] };
  const words = t.toLowerCase().split(/[\s,]+/).filter(Boolean);
  return { exact: null, options: list.filter((c) => c.active !== false && words.every((w) => c.name.toLowerCase().includes(w))).slice(0, 6).map((c) => c.id) };
}
