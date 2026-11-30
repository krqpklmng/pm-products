/** Claude token totals for one model on one day. Counts only, never message text. */
export interface TokenCounts { req: number; input: number; output: number; cw5m: number; cw1h: number; cacheRead: number }
/** "2026-11-24" → model id → totals. */
export type UsageDays = Record<string, Record<string, TokenCounts>>;
export interface ClaudeUsageDoc { days: UsageDays; updatedAt: number }

export interface FirebaseUsage {
  projectId: string;
  connected: boolean;
  reason?: string;
  reads?: number | null;
  writes?: number | null;
  deletes?: number | null;
  storedBytes?: number | null;
}
export interface UsageReport { claude: { days: UsageDays; updatedAt: number | null }; firebase: FirebaseUsage[] }

export const FIRESTORE_FREE = { reads: 50_000, writes: 20_000, deletes: 20_000, storedBytes: 1024 ** 3 };

/** Anthropic API list prices, USD per million tokens (Nov 2026). Models not listed stay unpriced. */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-fable-5-2": { input: 8, output: 40, cacheRead: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
};

const FIELDS = ["req", "input", "output", "cw5m", "cw1h", "cacheRead"] as const;
export const emptyCounts = (): TokenCounts => ({ req: 0, input: 0, output: 0, cw5m: 0, cw1h: 0, cacheRead: 0 });
export const tokenTotal = (c: TokenCounts) => c.input + c.output + c.cw5m + c.cw1h + c.cacheRead;
export const addCounts = (a: TokenCounts, b: TokenCounts): TokenCounts =>
  Object.fromEntries(FIELDS.map((f) => [f, a[f] + b[f]])) as unknown as TokenCounts;

export interface UsageValue { input: number; output: number; cacheWrite: number; cacheRead: number; total: number }
/** Value at API list prices; null when the model has no listed price. Cache writes: 1.25x input (5 min), 2x (1 hour). */
export function usageValue(model: string, c: TokenCounts): UsageValue | null {
  const p = PRICES[model];
  if (!p) return null;
  const input = (c.input * p.input) / 1e6, output = (c.output * p.output) / 1e6, cacheRead = (c.cacheRead * p.cacheRead) / 1e6;
  const cacheWrite = (c.cw5m * p.input * 1.25 + c.cw1h * p.input * 2) / 1e6;
  return { input, output, cacheWrite, cacheRead, total: input + output + cacheWrite + cacheRead };
}

/** Validates an uploaded payload. Returns null when any part is malformed. */
export function parseUsageDays(raw: unknown): UsageDays | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const days = Object.entries(raw);
  if (days.length > 800) return null;
  const out: UsageDays = {};
  for (const [day, models] of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !models || typeof models !== "object") return null;
    out[day] = {};
    for (const [model, v] of Object.entries(models as Record<string, unknown>)) {
      if (!/^[a-z0-9.@-]{1,80}$/.test(model) || !v || typeof v !== "object") return null;
      const c = emptyCounts();
      for (const f of FIELDS) {
        const n = (v as Record<string, unknown>)[f];
        if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) return null;
        c[f] = n;
      }
      out[day]![model] = c;
    }
  }
  return out;
}

/** Old logs get deleted, so a re-sync keeps the larger total for each day and model. */
export function mergeUsageDays(prev: UsageDays, next: UsageDays): UsageDays {
  const out: UsageDays = { ...prev };
  for (const [day, models] of Object.entries(next)) {
    out[day] = { ...out[day] };
    for (const [m, c] of Object.entries(models)) {
      const old = out[day]![m];
      if (!old || tokenTotal(c) >= tokenTotal(old)) out[day]![m] = c;
    }
  }
  return out;
}

/** Adds up several computers. */
export function sumUsageDays(list: UsageDays[]): UsageDays {
  const out: UsageDays = {};
  for (const days of list) for (const [day, models] of Object.entries(days)) {
    const d = (out[day] ??= {});
    for (const [m, c] of Object.entries(models)) d[m] = addCounts(d[m] ?? emptyCounts(), c);
  }
  return out;
}

export interface UsageSummary {
  days: { day: string; counts: TokenCounts; value: UsageValue }[];
  counts: TokenCounts; value: UsageValue; unpriced: string[];
}
export function summarizeUsage(days: UsageDays): UsageSummary {
  const zero = (): UsageValue => ({ input: 0, output: 0, cacheWrite: 0, cacheRead: 0, total: 0 });
  const addV = (a: UsageValue, b: UsageValue): UsageValue => ({ input: a.input + b.input, output: a.output + b.output, cacheWrite: a.cacheWrite + b.cacheWrite, cacheRead: a.cacheRead + b.cacheRead, total: a.total + b.total });
  const unpriced = new Set<string>();
  const rows = Object.keys(days).sort().map((day) => {
    let counts = emptyCounts(), value = zero();
    for (const [m, c] of Object.entries(days[day]!)) {
      counts = addCounts(counts, c);
      const v = usageValue(m, c);
      if (v) value = addV(value, v); else unpriced.add(m);
    }
    return { day, counts, value };
  });
  return { days: rows, counts: rows.reduce((s, r) => addCounts(s, r.counts), emptyCounts()), value: rows.reduce((s, r) => addV(s, r.value), zero()), unpriced: [...unpriced].sort() };
}
