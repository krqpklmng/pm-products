import type { FirebaseUsage } from "@pm/shared";
import { accessToken, type ServiceAccount } from "./serviceAccount";

const SCOPE = ["https://www.googleapis.com/auth/monitoring.read"];

/** Firestore daily quotas reset around midnight Pacific time. */
export function pacificMidnight(now: number): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(now).map((x) => [x.type, Number(x.value)]));
  return Math.floor(now / 1000) * 1000 - ((p.hour! * 60 + p.minute!) * 60 + p.second!) * 1000;
}

async function series(sa: ServiceAccount, token: string, metric: string, start: number, end: number, sum: boolean): Promise<number | null> {
  const u = new URL(`https://monitoring.googleapis.com/v3/projects/${sa.project_id}/timeSeries`);
  const q: Record<string, string> = {
    filter: `metric.type="firestore.googleapis.com/${metric}" AND resource.type="firestore.googleapis.com/Database"`,
    "interval.startTime": new Date(start).toISOString(),
    "interval.endTime": new Date(end).toISOString(),
    "aggregation.crossSeriesReducer": "REDUCE_SUM",
    "aggregation.perSeriesAligner": sum ? "ALIGN_SUM" : "ALIGN_NEXT_OLDER",
    "aggregation.alignmentPeriod": `${Math.max(60, Math.floor((end - start) / 1000))}s`,
  };
  for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
  const r = await fetch(u, { headers: { authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(`monitoring_${r.status}`);
  const j = (await r.json()) as { timeSeries?: { points?: { value?: { int64Value?: string; doubleValue?: number } }[] }[] };
  const points = j.timeSeries?.flatMap((s) => s.points ?? []) ?? [];
  if (!points.length) return null;
  const n = (p: (typeof points)[number]) => Number(p.value?.int64Value ?? p.value?.doubleValue ?? 0);
  return sum ? points.reduce((s, p) => s + n(p), 0) : n(points[0]!);
}

/** Never throws: a project without access is reported as not connected. */
export async function firebaseUsage(sa: ServiceAccount, now = Date.now()): Promise<FirebaseUsage> {
  try {
    const token = await accessToken(sa, SCOPE);
    const day = Math.min(pacificMidnight(now), now - 60_000);
    const [reads, writes, deletes, storedBytes] = await Promise.all([
      series(sa, token, "document/read_ops_count", day, now, true),
      series(sa, token, "document/write_ops_count", day, now, true),
      series(sa, token, "document/delete_ops_count", day, now, true),
      series(sa, token, "storage/data_and_index_storage_bytes", now - 48 * 3_600_000, now, false),
    ]);
    return { projectId: sa.project_id, connected: true, reads, writes, deletes, storedBytes };
  } catch (e) {
    const reason = (e as Error).message === "monitoring_403" ? "no_permission" : "unavailable";
    return { projectId: sa.project_id, connected: false, reason };
  }
}
