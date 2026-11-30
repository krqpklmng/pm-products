import type { Account } from "./accounts";

/** V1's dues fields, still on older accounts. */
type Legacy = Account & { monthlyDues?: number; memberSince?: string | null; paidThrough?: string | null };
const FIELDS: [keyof Account, string][] = [["nickname", "Nickname"], ["reclubName", "Reclub name"], ["reclubHandle", "Reclub ID"], ["phone", "Phone"], ["email", "Email"], ["duprId", "DUPR ID"], ["level", "Level"], ["avatar", "Photo"]];

/** What changes on `keep` when `gone` (same person) is merged into it. Only owners may change a credit limit. */
export function mergeAccounts(keep: Account, gone: Account, canSetLimit: boolean): { update: Record<string, unknown>; copied: string[]; membership: "copied" | "extended" | null } {
  if (keep.id === gone.id) throw new Error("Pick two different accounts.");
  const a = keep as Legacy, b = gone as Legacy, u: Record<string, unknown> = {}, copied: string[] = [];
  FIELDS.forEach(([k, label]) => { if (!a[k] && b[k]) { u[k] = b[k]; copied.push(label); } });
  if (u.level) u.pref = b.pref ?? "near";
  if (b.isMember && !a.isMember) Object.assign(u, { isMember: true, ...(b.monthlyDues != null ? { monthlyDues: b.monthlyDues } : {}), ...(b.memberSince ? { memberSince: b.memberSince } : {}), ...(b.paidThrough ? { paidThrough: b.paidThrough } : {}) });
  else if (b.isMember && a.isMember && (b.paidThrough ?? "") > (a.paidThrough ?? "")) u.paidThrough = b.paidThrough;
  let membership: "copied" | "extended" | null = null;
  if (b.memberId && !a.memberId) {
    Object.assign(u, { isMember: true, memberId: b.memberId, memberNo: b.memberNo ?? null, planId: b.planId ?? null, planName: b.planName ?? null, expiresOn: b.expiresOn ?? null, memberStart: b.memberStart ?? null });
    membership = "copied";
  } else if (b.memberId && a.memberId && (b.expiresOn ?? "") > (a.expiresOn ?? "")) {
    Object.assign(u, { expiresOn: b.expiresOn, planId: b.planId ?? null, planName: b.planName ?? null });
    membership = "extended";
  }
  if (canSetLimit && (b.creditLimit ?? 0) > (a.creditLimit ?? 0)) u.creditLimit = b.creditLimit;
  u.balance = (a.balance ?? 0) + (b.balance ?? 0);
  u.credit = (a.credit ?? 0) + (b.credit ?? 0);
  if (a.loyaltyUsed || b.loyaltyUsed) u.loyaltyUsed = (a.loyaltyUsed ?? 0) + (b.loyaltyUsed ?? 0);
  return { update: u, copied, membership };
}
