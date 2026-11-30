// Sample data for `vite build --mode demo` visual checks only.
import { POS_MODULES } from "@pm/shared";
import { setFixtures } from "./lib/data";
const DAY = 86_400_000, now = Date.now();
const pos = { id: "pos", path: "products/pos", name: "PicklePOS", active: true, modules: POS_MODULES.map(([id, name, description, core]) => ({ id, name, description, core })) };
const sub = { id: "pos", path: "clients/pkl/subscriptions/pos", productId: "pos", packageId: "pos-pro", packageName: "POS Pro", status: "active", version: 4, limits: { staff: 10, courts: 4, devices: 3 },
  modules: { core: { source: "package", startsAt: now - 20 * DAY, expiresAt: now + 10 * DAY }, accounts: { source: "package", startsAt: now - 20 * DAY, expiresAt: now + 10 * DAY },
    openPlay: { source: "package", startsAt: now - 20 * DAY, expiresAt: now + 10 * DAY }, inventory: { source: "free", startsAt: now - 40 * DAY, expiresAt: now - 2 * DAY, note: "Launch promo" },
    membership: { source: "addon", startsAt: now - 3 * DAY, expiresAt: now + 4 * DAY } } };
setFixtures({
  usage: {
    claude: { updatedAt: now, days: {
      "2026-11-24": { "claude-opus-5-5": { req: 245, input: 582, output: 478430, cw5m: 0, cw1h: 1390022, cacheRead: 92882379 } },
      "2026-11-25": { "claude-opus-5-5": { req: 157, input: 360, output: 322910, cw5m: 0, cw1h: 1104377, cacheRead: 44708574 } },
      "2026-11-26": { "claude-opus-5-5": { req: 82, input: 196, output: 169859, cw5m: 0, cw1h: 635498, cacheRead: 16133368 } },
    } },
    firebase: [{ projectId: "demo-licensing", connected: true, reads: 18400, writes: 3200, deletes: null, storedBytes: 236223201 }, { projectId: "demo-pos", connected: false, reason: "no_permission" }],
  },
  products: [pos],
  clients: [{ id: "pkl", path: "clients/pkl", name: "PKL Pickleball", slug: "pkl", status: "active" }, { id: "court-one", path: "clients/court-one", name: "Court One Calapan", slug: "court-one", status: "active" }],
  subscriptionsAll: [sub],
  packages: [{ id: "pos-basic", path: "packages/pos-basic", productId: "pos", name: "POS Basic", active: true, modules: ["core", "accounts"], limits: { staff: 5, courts: 4, devices: 2 }, defaultTermDays: 30, listPrice: 150000, sortOrder: 1 },
    { id: "pos-pro", path: "packages/pos-pro", productId: "pos", name: "POS Pro", active: true, modules: ["core", "accounts", "openPlay", "queuing", "bookings"], limits: { staff: 10, courts: 6, devices: 3 }, defaultTermDays: 30, listPrice: 300000, sortOrder: 2 }],
  "clients/pkl": { name: "PKL Pickleball", slug: "pkl", status: "active", contact: { person: "Maria Santos", mobile: "0917 555 0199" }, logins: { pos: { username: "owner", at: now - 20 * DAY } } },
  "clients/pkl/subscriptions/pos": sub,
  "payments:pkl": [{ id: "p1", path: "x", date: now - 20 * DAY, amountCentavos: 300000, method: "gcash", reference: "7012 334 1290", productId: "pos" }],
});
