/** Open Play + vouchers helpers, same rules as V1. */
import { memberPriced, type MemberSettings } from "./membership";
import type { Account } from "./accounts";

export interface ClubSession { code: string; day: string; hour: number; start: string; title: string; url?: string; time?: string; date?: string; counts?: string }
export interface RcPlayer { id?: string | null; handle?: string | null; name: string; avatar?: string | null; guest?: boolean; sec?: string; manual?: string; acct?: string }

export const opKey = (dateKey: string, session: string, p: Pick<RcPlayer, "handle" | "name">) => `${dateKey}_${session}_${(p.handle || p.name).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
export const cleanTitle = (t?: string) => (t ?? "").replace(/[\u{1F300}-\u{1FAFF}☀-➿️]/gu, "").replace(/\s+/g, " ").trim();

export function sessionTier(sessions: ClubSession[], code: string): string {
  const s = sessions.find((x) => x.code === code);
  if (!s) return "";
  if (s.hour < 12) return "morning";
  const ev = sessions.filter((x) => x.day === s.day && x.hour >= 12).sort((a, b) => a.start.localeCompare(b.start));
  return `evening ${ev.findIndex((x) => x.code === code) + 1}`;
}
export function pickSession(sessions: ClubSession[], today: string, now: number): string {
  const t = sessions.filter((x) => x.day === today);
  return (t.find((x) => Date.parse(x.start) + 4 * 3_600_000 > now) ?? t[0] ?? sessions[0])?.code ?? "";
}

export function findAccountFor<T extends Pick<Account, "id" | "reclubHandle" | "reclubName">>(customers: T[], p: Pick<RcPlayer, "name" | "handle" | "acct">): T | null {
  const nm = p.name.trim().toLowerCase();
  return (p.acct ? customers.find((c) => c.id === p.acct) : undefined)
    ?? customers.find((c) => (p.handle && (c.reclubHandle ?? "").toLowerCase() === p.handle.toLowerCase()) || (c.reclubName ?? "").trim().toLowerCase() === nm) ?? null;
}

/** Open Play price for one player. */
export function opPrice(i: { fee: number | null; menuPrice: number; optionDelta: number; account: Pick<Account, "memberId" | "expiresOn"> | null; rules: { from: number; to: number }[]; settings: MemberSettings; today: string; memberOn: boolean }) {
  if (i.fee == null) return { price: i.menuPrice + i.optionDelta, srp: null, source: "menu" as const };
  const rule = i.memberOn && i.account && memberPriced(i.account, i.settings, i.today) ? i.rules.find((r) => r.from === i.fee) : undefined;
  return rule ? { price: rule.to, srp: i.fee, source: "member" as const } : { price: i.fee, srp: null, source: "reclub" as const };
}

export interface Voucher { code?: string; label?: string | null; maxUses?: number; uses?: number; status?: "unused" | "used" | "void"; expires?: string | null }
export const voucherStatus = (v: Voucher, today: string) =>
  v.status === "void" ? "void" : (v.uses ?? 0) >= (v.maxUses ?? 1) ? "used" : v.expires && v.expires < today ? "expired" : "unused";
/** Warning shown before recording a free pass with this code (still allowed, like V1). */
export function voucherWarning(v: Voucher | null, usesCount: number, today: string): string | null {
  if (!v) return `This code isn't in the voucher list${usesCount ? `, and it was already used ${usesCount}×.` : "."}`;
  const st = voucherStatus(v, today);
  if (st === "void") return "This voucher was voided.";
  if (st === "expired") return `This voucher expired on ${v.expires}.`;
  if (st === "used" || usesCount >= (v.maxUses ?? 1)) return "This voucher was already used.";
  return null;
}
const VCH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function makeVoucherCodes(prefix: string, n: number, existing: Set<string>, rand: (n: number) => number[] = (k) => Array.from(crypto.getRandomValues(new Uint8Array(k)))): string[] {
  const P = prefix.trim().toUpperCase().replace(/[^A-Z0-9]/g, ""), out: string[] = [];
  let guard = 0;
  while (out.length < n && guard++ < n * 50) {
    const c = (P ? `${P}-` : "") + rand(5).map((x) => VCH[x % VCH.length]).join("");
    if (!existing.has(c) && !out.includes(c)) out.push(c);
  }
  return out;
}
