import { getDocs, query, where } from "firebase/firestore";
import { buildReports, dateKey, isoPlus, todayISO, type OpReport, type PaidSlot, type QMatch, type QueueDoc, type ReportInput, type RunDoc, type SlotDoc } from "@pm/shared";
import { col, useLive } from "./live";
import { onSignedOut } from "@/lib/signOutHooks";

/** Open Play documents for a range of days, read once. Ranges that ended before today stay in memory until Refresh. */
type Raw = Omit<ReportInput, "accounts" | "now">;
/** Sample data for demo mode (set by demoOpenPlay). */
export const demo: { raw: Raw | null } = { raw: null };
const cache = new Map<string, Promise<unknown>>();
export const clearReports = () => cache.clear();
onSignedOut(clearReports);
export const dkAgo = (days: number) => isoPlus(todayISO(), -days).replaceAll("-", "");

const read = async <T>(tenant: string, name: string, from: string, to: string): Promise<(T & { id: string })[]> =>
  (await getDocs(query(col(tenant, name), where("dateKey", ">=", from), where("dateKey", "<=", to)))).docs.map((d) => ({ ...(d.data() as T), id: d.id }));
function keep<T>(key: string, past: boolean, f: () => Promise<T>): Promise<T> {
  const old = cache.get(key) as Promise<T> | undefined;
  if (old) return old;
  const p = f();
  if (past) { cache.set(key, p); p.catch(() => cache.delete(key)); }
  return p;
}
/** Sessions that were run, for the picker. */
export const loadRuns = async (tenant: string, days = 90): Promise<RunDoc[]> => demo.raw ? demo.raw.runs : read<RunDoc>(tenant, "openPlayActive", dkAgo(days - 1), dateKey());

export async function loadReports(tenant: string, from: string, to: string): Promise<OpReport[]> {
  const day = (k: string) => k.slice(0, 8) >= from && k.slice(0, 8) <= to, raw = demo.raw ? { ...demo.raw, runs: demo.raw.runs.filter((r) => day(r.dateKey)), slots: demo.raw.slots.filter((s) => day(s.key)) } : await keep(`${tenant}|${from}|${to}`, to < dateKey(), async (): Promise<Raw> => {
    const [runs, slots, matches, players] = await Promise.all([read<RunDoc>(tenant, "openPlayActive", from, to), read<PaidSlot>(tenant, "openPlayPaid", from, to), read<QMatch>(tenant, "queueMatches", from, to), read<QueueDoc>(tenant, "queuePlayers", from, to)]);
    return { runs, slots: slots.map((s) => ({ ...s, key: s.id }) as SlotDoc), matches, queue: Object.fromEntries(players.map((p) => [p.id, p])) };
  });
  return buildReports({ ...raw, accounts: useLive.getState().customers, now: Date.now() });
}
