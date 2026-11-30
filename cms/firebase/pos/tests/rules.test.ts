import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, type Firestore } from "firebase/firestore";

const T = "pkl", FAR = 9_000_000_000;
let env: RulesTestEnvironment;

const as = (r: string, mods: string[] = ["core", "investor", "analytics"]): Firestore =>
  env.authenticatedContext(`u-${r}`, { t: T, r, m: Object.fromEntries(mods.map((m) => [m, FAR])) }).firestore() as unknown as Firestore;
const d = (db: Firestore, path: string) => doc(db, `companies/${T}/${path}`);
const OWNERSHIP = ["investors/i1", "capital/k1", "payouts/p1"];
const COSTS = ["assets/a1", "loans/l1", "taxes/t1", "settings/goals"];

beforeAll(async () => {
  env = await initializeTestEnvironment({ projectId: "demo-pm-rules", firestore: { rules: readFileSync("firebase/pos/firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 } });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    for (const p of [...OWNERSHIP, ...COSTS]) await setDoc(d(db, p), { x: 1 });
    await setDoc(d(db, "settings/main"), { venueName: "PKL" });
  });
});

describe("Investor module rules", () => {
  it("owner writes investors, capital, payouts, assets, goals", async () => {
    const db = as("owner");
    for (const p of ["investors/i2", "capital/k2", "payouts/p2", "assets/a2", "settings/goals"]) await assertSucceeds(setDoc(d(db, p), { y: 2 }));
  });
  it("admin cannot write any Investor module collection", async () => {
    const db = as("admin");
    for (const p of [...OWNERSHIP, ...COSTS]) await assertFails(setDoc(d(db, p), { y: 2 }));
  });
  it("admin reads assets, loans, taxes and goals", async () => {
    const db = as("admin");
    for (const p of COSTS) await assertSucceeds(getDoc(d(db, p)));
  });
  it("admin cannot read investors, capital, payouts without investorAdmins", async () => {
    const db = as("admin");
    for (const p of OWNERSHIP) await assertFails(getDoc(d(db, p)));
  });
  it("admin reads investors when settings/main.investorAdmins is true", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(d(ctx.firestore() as unknown as Firestore, "settings/main"), { investorAdmins: true }); });
    const db = as("admin");
    for (const p of OWNERSHIP) await assertSucceeds(getDoc(d(db, p)));
  });
  it("cashier is denied all of them", async () => {
    const db = as("cashier");
    for (const p of [...OWNERSHIP, ...COSTS]) { await assertFails(getDoc(d(db, p))); await assertFails(setDoc(d(db, p), { y: 2 })); }
  });
  it("cashier cannot read settings/goals through settings/{id}", async () => {
    await assertFails(getDoc(d(as("cashier"), "settings/goals")));
    await assertSucceeds(getDoc(d(as("cashier"), "settings/main")));
  });
  it("cashier can flag a month stale", async () => {
    const db = as("cashier", ["core"]);
    await assertSucceeds(setDoc(d(db, "reportFlags/m_202610"), { staleAt: serverTimestamp() }));
    await assertFails(setDoc(d(db, "reportFlags/m_202610"), { staleAt: serverTimestamp(), x: 1 }));
    await assertFails(getDoc(d(db, "reportFlags/m_202610")));
  });
  it("admin with only ownerAnalytics reads and writes reports", async () => {
    const db = as("admin", ["core", "ownerAnalytics"]);
    await assertSucceeds(setDoc(d(db, "reports/m_202610"), { v: 1 }));
    await assertSucceeds(getDoc(d(db, "reports/m_202610")));
    await assertFails(setDoc(d(as("admin", ["core"]), "reports/m_202610"), { v: 1 }));
  });
  it("capital cannot be deleted, even by owner", async () => {
    await assertFails(deleteDoc(d(as("owner"), "capital/k1")));
    await assertFails(deleteDoc(d(as("owner"), "payouts/p1")));
  });
  it("a voided capital or payout cannot be voided again", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      await setDoc(d(db, "capital/kv"), { status: "void" }); await setDoc(d(db, "payouts/pv"), { status: "void" });
      await setDoc(d(db, "capital/ka"), { status: "active" });
    });
    const db = as("owner");
    await assertFails(updateDoc(d(db, "capital/kv"), { status: "void", voidReason: "again" }));
    await assertFails(updateDoc(d(db, "payouts/pv"), { status: "void", voidReason: "again" }));
    await assertSucceeds(updateDoc(d(db, "capital/ka"), { status: "void", voidReason: "typo" }));
  });
  it("owner with an expired investor module cannot write", async () => {
    const db = env.authenticatedContext("u-x", { t: T, r: "owner", m: { core: FAR, investor: 1 } }).firestore() as unknown as Firestore;
    await assertFails(setDoc(d(db, "assets/a3"), { y: 2 }));
    await assertSucceeds(getDoc(d(db, "assets/a1")));
  });
});
