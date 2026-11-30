import { afterEach, describe, expect, it, vi } from "vitest";
import type { ClaudeUsageDoc } from "@pm/shared";
import { handleUsageReport, handleUsageSync, type UsageStore } from "../src/routes/usage";
import { firebaseUsage, pacificMidnight } from "../src/google/monitoring";
import * as serviceAccount from "../src/google/serviceAccount";
import worker from "../src/index";

const KEY = "k".repeat(32), SRC = "0123456789abcdef";
const days = { "2026-11-24": { "claude-opus-5-5": { req: 1, input: 1, output: 2, cw5m: 0, cw1h: 3, cacheRead: 4 } } };
const store = (doc: ClaudeUsageDoc | null = null) => ({ get: vi.fn(async () => doc), set: vi.fn(async () => {}), list: vi.fn(async () => (doc ? [doc] : [])) }) satisfies UsageStore;
afterEach(() => vi.restoreAllMocks());

describe("usage sync", () => {
  it("rejects a wrong, missing or short key without writing", async () => {
    const s = store();
    for (const [t, k] of [["x", KEY], [null, KEY], ["", ""], ["short", "short"], [KEY, undefined]] as const) expect((await handleUsageSync(s, { source: SRC, days }, t, k)).status).toBe(403);
    expect(s.set).not.toHaveBeenCalled();
  });
  it("rejects bad sources and payloads", async () => {
    expect((await handleUsageSync(store(), { source: "../clients", days }, KEY, KEY)).status).toBe(400);
    expect((await handleUsageSync(store(), { source: SRC, days: { x: 1 } }, KEY, KEY)).status).toBe(400);
  });
  it("stores totals under the computer's id", async () => {
    const s = store();
    expect((await handleUsageSync(s, { source: SRC, days }, KEY, KEY)).status).toBe(200);
    expect(s.set).toHaveBeenCalledWith(`claudeUsage/${SRC}`, expect.objectContaining({ days }));
  });
});

describe("usage report", () => {
  it("is empty, not invented, before the first sync", async () => {
    expect((await handleUsageReport(store(), async () => [])).body).toEqual({ claude: { days: {}, updatedAt: null }, firebase: [] });
  });
  it("requires the owner", async () => {
    const r = await worker.fetch(new Request("https://x/usage/report", { method: "POST", body: "{}" }), { LICENSING_SA: "{}", LICENSING_DB_URL: "", PRODUCTS: "{}" });
    expect(r.status).toBe(403);
  });
});

describe("firebase usage", () => {
  const sa = { project_id: "p", client_email: "e", private_key: "k" };
  it("finds Pacific midnight in winter and summer", () => {
    expect(new Date(pacificMidnight(Date.parse("2026-11-26T07:30:00Z"))).toISOString()).toBe("2026-11-25T08:00:00.000Z");
    expect(new Date(pacificMidnight(Date.parse("2026-07-01T12:00:00Z"))).toISOString()).toBe("2026-07-01T07:00:00.000Z");
  });
  it("reports a 403 as not connected", async () => {
    vi.spyOn(serviceAccount, "accessToken").mockResolvedValue("t");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 403 })));
    expect(await firebaseUsage(sa)).toEqual({ projectId: "p", connected: false, reason: "no_permission" });
    vi.unstubAllGlobals();
  });
  it("sums counts, and reports no data as null", async () => {
    vi.spyOn(serviceAccount, "accessToken").mockResolvedValue("t");
    vi.stubGlobal("fetch", vi.fn(async (u: URL) => new Response(JSON.stringify(String(u).includes("read_ops") ? { timeSeries: [{ points: [{ value: { int64Value: "7" } }, { value: { int64Value: "5" } }] }] } : {}))));
    expect(await firebaseUsage(sa)).toMatchObject({ connected: true, reads: 12, writes: null });
    vi.unstubAllGlobals();
  });
});
