import { mergeUsageDays, parseUsageDays, sumUsageDays, type ClaudeUsageDoc, type FirebaseUsage, type UsageReport } from "@pm/shared";
import { fail, ok, type Result } from "./http";

export interface UsageStore {
  get(path: string): Promise<ClaudeUsageDoc | null>;
  set(path: string, data: Record<string, unknown>): Promise<void>;
  list(collection: string): Promise<ClaudeUsageDoc[]>;
}

/** Token totals from scripts/sync-claude-usage.mjs, one document per computer. */
export async function handleUsageSync(store: UsageStore, b: { source?: unknown; days?: unknown }, token: string | null, key: string | undefined): Promise<Result> {
  if (!key || key.length < 24 || token !== key) return fail(403, "bad_sync_key");
  if (typeof b.source !== "string" || !/^[a-f0-9]{16}$/.test(b.source)) return fail(400, "bad_source");
  const days = parseUsageDays(b.days);
  if (!days) return fail(400, "bad_usage");
  const path = `claudeUsage/${b.source}`;
  const prev = await store.get(path);
  await store.set(path, { days: mergeUsageDays(prev?.days ?? {}, days), updatedAt: Date.now() });
  return ok({ ok: true, days: Object.keys(days).length });
}

export async function handleUsageReport(store: UsageStore, firebase: () => Promise<FirebaseUsage[]>): Promise<Result> {
  const [docs, fb] = await Promise.all([store.list("claudeUsage"), firebase()]);
  const body: UsageReport = {
    claude: { days: sumUsageDays(docs.map((d) => d.days ?? {})), updatedAt: docs.length ? Math.max(...docs.map((d) => d.updatedAt)) : null },
    firebase: fb,
  };
  return ok(body);
}
