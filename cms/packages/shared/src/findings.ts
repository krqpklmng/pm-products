/** "What stands out" on the Business Owner tab: rule-based findings, each with a next step. */
import { hourLabel } from "./bookings";
import { peso } from "./money";
import { cashierRows, usePct, type RangeTotals } from "./owner";

export type FindingId = "goal" | "noshow" | "full" | "voids" | "slow" | "dead";
/** Worst first is this fixed order: peso impact isn't comparable across rules. */
const ORDER: FindingId[] = ["goal", "noshow", "full", "voids", "slow", "dead"];
export interface Finding { id: FindingId; icon: string; text: string; action: string }
export interface FindingsInput { t: RangeTotals; days: number; idle: { name: string; stockValue: number }[]; goals: { monthlyIncome?: number; utilizationPct?: number } }
export const MIN_FINDING_DAYS = 14;
const WD = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const pct = (x: number) => Math.round(x * 100);
/** "1–4 PM", or "11 AM–2 PM" across noon. The end hour is exclusive. */
const span = (a: number, b: number) => { const A = hourLabel(a), B = hourLabel(b); return A.slice(-2) === B.slice(-2) ? `${A.slice(0, -3)}–${B}` : `${A}–${B}`; };

/** The slowest run of 3+ consecutive open hours on one weekday, each under 25% booked. */
function slowBlock(t: RangeTotals) {
  let best: { w: number; a: number; b: number; share: number } | null = null;
  for (let w = 0; w < 7; w++) {
    const low = (h: number) => (t.open[w]![h] ?? 0) > 0 && t.booked[w]![h]! / t.open[w]![h]! < 0.25;
    for (let h = 0; h < 24; ) {
      if (!low(h)) { h++; continue; }
      let e = h; while (e < 24 && low(e)) e++;
      if (e - h >= 3) {
        let bk = 0, op = 0; for (let i = h; i < e; i++) { bk += t.booked[w]![i]!; op += t.open[w]![i]!; }
        const share = bk / op;
        if (!best || share < best.share || (share === best.share && e - h > best.b - best.a)) best = { w, a: h, b: e, share };
      }
      h = e;
    }
  }
  return best;
}

export function ownerFindings(i: FindingsInput): Finding[] {
  if (i.days < MIN_FINDING_DAYS) return [];
  const { t } = i, out: Finding[] = [];
  const goalAct = "Check the slow blocks below and this month's promos.";
  const pace = (t.income / i.days) * 30, use = usePct(t);
  if (i.goals.monthlyIncome && pace < 0.9 * i.goals.monthlyIncome)
    out.push({ id: "goal", icon: "flag", text: `At this pace income reaches ${peso(Math.round(pace))} a month, ${pct(1 - pace / i.goals.monthlyIncome)}% under the ${peso(i.goals.monthlyIncome)} goal.`, action: goalAct });
  else if (i.goals.utilizationPct && use != null && use * 100 < 0.9 * i.goals.utilizationPct)
    out.push({ id: "goal", icon: "flag", text: `Courts are ${pct(use)}% used, under the ${i.goals.utilizationPct}% goal.`, action: goalAct });
  if (t.lost.noShow.n >= 5) out.push({ id: "noshow", icon: "event_busy", text: `${t.lost.noShow.n} no-shows cost about ${peso(t.lost.noShow.value)} in court time.`, action: "Ask for a deposit on prime-time bookings." });
  if (t.lost.full.n >= 5) out.push({ id: "full", icon: "block", text: `${t.lost.full.n} booking requests were turned away because courts were full.`, action: "Demand is there. Consider a higher peak rate." });
  const v = cashierRows(t).filter((r) => (r.high.voids && r.voids >= 5) || (r.high.discounts && r.discounts >= 5)).sort((a, b) => b.voids - a.voids)[0];
  if (v) out.push({ id: "voids", icon: "report", text: v.high.voids && v.voids >= 5 ? `${v.name} has ${v.voids} voids, over twice the team average.` : `${v.name} gave ${v.discounts} discounts worth ${peso(v.discountValue)}, over twice the team average.`, action: `Review them with ${v.name}.` });
  const s = slowBlock(t);
  if (s) out.push({ id: "slow", icon: "trending_down", text: `${WD[s.w]}s, ${span(s.a, s.b)} courts are only ${pct(s.share)}% booked, the slowest block of the week.`, action: "Try an off-peak rate or a daytime Open Play." });
  if (i.idle.length >= 3) out.push({ id: "dead", icon: "inventory_2", text: `${i.idle.length} store items haven't sold in 30 days, ${peso(i.idle.reduce((a, x) => a + x.stockValue, 0))} tied up in stock.`, action: "Bundle or discount them." });
  return out.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).slice(0, 5);
}
