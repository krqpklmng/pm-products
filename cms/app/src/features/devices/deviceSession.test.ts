import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ emit: (_: boolean) => {}, unwatch: vi.fn(), api: vi.fn(), remove: vi.fn(async () => {}) }));
vi.mock("@/env", () => ({ licensingConfig: { apiKey: "k", databaseURL: "d" } }));
vi.mock("@/lib/api", () => ({ api: h.api, ApiError: class extends Error { constructor(public status: number, public code: string, public data: unknown) { super(code); } } }));
vi.mock("firebase/app", () => ({ initializeApp: vi.fn(), getApps: () => [] }));
vi.mock("firebase/auth", () => ({ getAuth: vi.fn(), signInWithCustomToken: vi.fn(async () => {}) }));
vi.mock("firebase/database", () => ({
  getDatabase: vi.fn(), ref: vi.fn(), onDisconnect: () => ({ remove: h.remove }),
  onValue: (_: unknown, cb: (s: { exists(): boolean }) => void) => { h.emit = (x) => cb({ exists: () => x }); return h.unwatch; },
}));

import { ApiError } from "@/lib/api";
import { runSignOutHooks } from "@/lib/signOutHooks";
import { claimDevice, RECLAIM_MS, useDevice } from "./deviceSession";

beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); h.api.mockReset().mockResolvedValue({ token: "t" }); });
afterEach(() => { runSignOutHooks(); vi.useRealTimers(); });

describe("device slot", () => {
  it("refresh: the old page's onDisconnect deletes the slot → taken back, still signed in", async () => {
    const kicked = vi.fn();
    await claimDevice("pkl", kicked);
    h.emit(true); h.emit(false);
    await vi.advanceTimersByTimeAsync(RECLAIM_MS);
    h.emit(true);
    expect(h.api).toHaveBeenCalledTimes(2);
    expect(h.remove).toHaveBeenCalledTimes(2);
    expect(kicked).not.toHaveBeenCalled();
    expect(useDevice.getState().status).toBe("ok");
  });
  it("slot given to another device → signed out", async () => {
    const kicked = vi.fn();
    await claimDevice("pkl", kicked);
    h.emit(true); h.emit(false);
    h.api.mockRejectedValue(new ApiError(409, "device_limit", {}));
    await vi.advanceTimersByTimeAsync(RECLAIM_MS);
    expect(kicked).toHaveBeenCalledOnce();
  });
  it("network failure while taking it back → stays signed in and retries", async () => {
    const kicked = vi.fn();
    await claimDevice("pkl", kicked);
    h.emit(false);
    h.api.mockRejectedValueOnce(new Error("Failed to fetch"));
    await vi.advanceTimersByTimeAsync(RECLAIM_MS + 30_000);
    expect(h.api).toHaveBeenCalledTimes(3);
    expect(kicked).not.toHaveBeenCalled();
  });
  it("two mounts claim once; sign-out stops watching and allows a new claim", async () => {
    await Promise.all([claimDevice("pkl", vi.fn()), claimDevice("pkl", vi.fn())]);
    expect(h.api).toHaveBeenCalledTimes(1);
    h.emit(false);
    runSignOutHooks();
    await vi.advanceTimersByTimeAsync(RECLAIM_MS);
    expect(h.unwatch).toHaveBeenCalled();
    expect(h.api).toHaveBeenCalledTimes(1);
    expect(useDevice.getState().status).toBe("idle");
    await claimDevice("pkl", vi.fn());
    expect(h.api).toHaveBeenCalledTimes(2);
  });
});
