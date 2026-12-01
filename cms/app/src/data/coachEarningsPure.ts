/** coachEarnings/{payoutId}: what the coach may see of a payout — their pay only. */
export interface EarningsCopy { coachId: string; weekStart: string; weekEnd: string; status: "draft" | "final" | "void"; total: number; paid: number; sessions: { date: string; hour: number | null; hours: number; client: string; product: string; fee: number }[]; adjustments: { label: string; amount: number }[] }

export function earningsCopy(p: { coachId: string; weekStart: string; weekEnd: string; status: EarningsCopy["status"]; total: number; sessions: { date: string; hour: number | null; hours: number; client: string; product: string; fee: number }[]; adjustments: { label: string; amount: number }[] }, paid: number): EarningsCopy {
  return { coachId: p.coachId, weekStart: p.weekStart, weekEnd: p.weekEnd, status: p.status, total: p.total, paid,
    sessions: p.sessions.map((s) => ({ date: s.date, hour: s.hour, hours: s.hours, client: s.client, product: s.product, fee: s.fee })), adjustments: p.adjustments };
}
