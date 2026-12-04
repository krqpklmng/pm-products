import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc, writeBatch, type Firestore } from "firebase/firestore";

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

describe("Public sign-up page rules", () => {
  const ok = () => ({ name: "Juan Dela Cruz", nickname: null, phone: "0917 123 4567", email: null, reclubHandle: null, duprId: null, level: "Novice", pref: "near", source: "Friend",
    signup: true, light: true, balance: 0, creditLimit: 0, active: true, marketingOptIn: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
  const turnOn = (on: boolean) => env.withSecurityRulesDisabled(async (ctx) => { await setDoc(d(ctx.firestore() as unknown as Firestore, "settings/public"), { join: { on } }); });

  it("anyone can sign up when the page is on", async () => {
    await turnOn(true);
    await assertSucceeds(setDoc(d(anon(), "customers/s1"), ok()));
    await assertSucceeds(setDoc(d(anon(), "customers/s2"), { ...ok(), marketingOptIn: true, marketingAt: serverTimestamp() }));
  });
  it("not when the page is off or missing", async () => {
    await assertFails(setDoc(d(anon(), "customers/s1"), ok()));
    await turnOn(false);
    await assertFails(setDoc(d(anon(), "customers/s1"), ok()));
  });
  it("cannot give itself credit, a balance, extra fields, or consent without a time", async () => {
    await turnOn(true);
    await assertFails(setDoc(d(anon(), "customers/s1"), { ...ok(), creditLimit: 500000 }));
    await assertFails(setDoc(d(anon(), "customers/s1"), { ...ok(), balance: -1000 }));
    await assertFails(setDoc(d(anon(), "customers/s1"), { ...ok(), light: false }));
    await assertFails(setDoc(d(anon(), "customers/s1"), { ...ok(), isMember: true }));
    await assertFails(setDoc(d(anon(), "customers/s1"), { ...ok(), marketingOptIn: true }));
    await assertFails(setDoc(d(anon(), "customers/s1"), { ...ok(), level: "Pro" }));
    await assertFails(setDoc(d(anon(), "customers/s1"), { ...ok(), name: "" }));
  });
  it("the public can't read, change or delete accounts", async () => {
    await turnOn(true);
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(d(ctx.firestore() as unknown as Firestore, "customers/c1"), { name: "Ana", balance: 0 }); });
    await assertFails(getDoc(d(anon(), "customers/c1")));
    await assertFails(updateDoc(d(anon(), "customers/c1"), { name: "x" }));
    await assertFails(deleteDoc(d(anon(), "customers/c1")));
  });
});

describe("Coach rules", () => {
  const MODS = ["core", "coaches", "bookings", "publicBooking"];
  const coach = () => as("coach", MODS);
  const anon = () => env.unauthenticatedContext().firestore() as unknown as Firestore;
  const copy = (over: Record<string, unknown> = {}) => ({ coachId: "m", date: "2026-12-09", hour: 7, hours: 1, court: 2, slots: ["2026-12-09_07_c2"], product: "Private lesson", clientName: "Paolo", note: null,
    coachStatus: "pending", answeredBy: null, answeredByName: null, answeredAt: null, fee: 80000, createdAt: serverTimestamp(), ...over });
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore() as unknown as Firestore;
      await setDoc(d(db, "staff/u-coach"), { role: "coach", active: true, coachId: "m" });
      await setDoc(d(db, "coaches/m"), { name: "Coach Migs", uid: "u-coach", email: "m@x.co", active: true, bookable: true, clientRate: 100000, payRate: 70000 });
      await setDoc(d(db, "coaches/r"), { name: "Coach Ria", uid: "u-other", active: true });
      await setDoc(d(db, "orders/o1"), { total: 1 }); await setDoc(d(db, "customers/c1"), { name: "Ana" }); await setDoc(d(db, "coachPayouts/p1"), { coachId: "m" });
      await setDoc(d(db, "courtBookings/2026-12-09_07_c2"), { coachId: "m", coachStatus: "pending", status: "pending", price: 140000, phone: "0917" });
      await setDoc(d(db, "busy/2026-12-09_07_c2"), { date: "2026-12-09", hour: 7, court: 2 });
      await setDoc(d(db, "busy/2026-12-09_07_km"), { date: "2026-12-09", hour: 7, coachId: "m" });
      await setDoc(d(db, "coachBookings/g1"), copy());
      await setDoc(d(db, "coachBookings/g9"), copy({ coachId: "r" }));
      await setDoc(d(db, "coachBookings/g2"), copy({ coachStatus: "accepted" }));
      await setDoc(d(db, "settings/main"), { venueName: "PKL" });
      await setDoc(d(db, "settings/coaching"), { venueCharge: 10000 });
      await setDoc(d(db, "products/pc"), { name: "Duo Coaching", price: 130000, coachFee: 80000, needsCoach: true, type: "package" });
    });
  });
  it("a coach login cannot read orders, customers, payouts or court bookings", async () => {
    for (const p of ["orders/o1", "customers/c1", "coachPayouts/p1", "courtBookings/2026-12-09_07_c2", "settings/main"]) await assertFails(getDoc(d(coach(), p)));
  });
  it("a coach reads own profile and own booking copies only", async () => {
    await assertSucceeds(getDoc(d(coach(), "coaches/m")));
    await assertFails(getDoc(d(coach(), "coaches/r")));
    await assertSucceeds(getDoc(d(coach(), "coachBookings/g1")));
    await assertFails(getDoc(d(coach(), "coachBookings/g9")));
  });
  it("a coach writes own availability only", async () => {
    const s = { coachId: "m", days: [1], ranges: [{ from: 6, to: 10 }], autoAccept: true, start: "2026-12-07", end: null, exceptions: {} };
    await assertSucceeds(setDoc(d(coach(), "coachAvailability/s1"), s));
    await assertFails(setDoc(d(coach(), "coachAvailability/s2"), { ...s, coachId: "r" }));
    await assertSucceeds(setDoc(d(coach(), "coachPublic/m"), { series: [], updatedAt: serverTimestamp() }));
    await assertFails(setDoc(d(coach(), "coachPublic/r"), { series: [] }));
    await assertFails(setDoc(d(coach(), "coachPublic/m"), { series: [], bookable: true, clientRate: 1 }, { merge: true }));
  });
  it("a coach can't change their own rates", async () => {
    await assertFails(updateDoc(d(coach(), "coaches/m"), { payRate: 90000 }));
  });
  it("a coach accepts own pending request once", async () => {
    await assertSucceeds(updateDoc(d(coach(), "coachBookings/g1"), { coachStatus: "accepted", answeredBy: "u-coach", answeredByName: "Coach Migs", answeredAt: serverTimestamp() }));
    await assertFails(updateDoc(d(coach(), "coachBookings/g2"), { coachStatus: "declined" }));
    await assertFails(updateDoc(d(coach(), "coachBookings/g1"), { payRate: 70000 }));
    await assertSucceeds(updateDoc(d(coach(), "courtBookings/2026-12-09_07_c2"), { coachStatus: "accepted", coachAnsweredBy: "u-coach" }));
    await assertFails(updateDoc(d(coach(), "courtBookings/2026-12-09_07_c2"), { status: "reserved" }));
  });
  it("a coach can't edit price or other fields of a court booking", async () => {
    await assertFails(updateDoc(d(coach(), "courtBookings/2026-12-09_07_c2"), { coachStatus: "accepted", price: 0 }));
  });
  it("a coach declines: marks own pending booking and copy declined in one batch; the booking stays", async () => {
    const db = coach(), b = writeBatch(db);
    b.update(d(db, "courtBookings/2026-12-09_07_c2"), { coachStatus: "declined", coachAnsweredBy: "u-coach", coachAnsweredByName: "Coach Migs", coachAnsweredAt: serverTimestamp() });
    b.update(d(db, "coachBookings/g1"), { coachStatus: "declined", answeredBy: "u-coach", answeredByName: "Coach Migs", answeredAt: serverTimestamp(), declineReason: null });
    await assertSucceeds(b.commit());
  });
  it("a coach can't delete bookings or free held hours", async () => {
    await assertFails(deleteDoc(d(coach(), "courtBookings/2026-12-09_07_c2")));
    await assertFails(deleteDoc(d(coach(), "busy/2026-12-09_07_km")));
    await assertFails(deleteDoc(d(coach(), "busy/2026-12-09_07_c2")));
  });
  it("public creates a coach copy only with the exact keys, pending or accepted, and the menu's coach fee", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(d(ctx.firestore() as unknown as Firestore, "license/current"), { modules: { publicBooking: { expiresAt: FAR * 1000 } }, status: "active" }); });
    const db = anon(), b = writeBatch(db);
    b.set(d(db, "courtBookings/2026-12-09_10_c2"), { date: "2026-12-09", hour: 10, court: 2, group: "g3", kind: "coaching", coachId: "m", productId: "pc", coachFee: 80000, price: 130000, status: "pending", source: "online", customerName: "Paolo", phone: "0917 123 4567", email: "" });
    b.set(d(db, "busy/2026-12-09_10_c2"), { date: "2026-12-09", hour: 10, court: 2 });
    b.set(d(db, "coachBookings/g3"), copy({ hour: 10, slots: ["2026-12-09_10_c2"] }));
    await assertSucceeds(b.commit());
    await assertFails(setDoc(d(anon(), "coachBookings/g7"), copy({ slots: ["2026-12-09_11_c2"] })));
    await assertFails(setDoc(d(anon(), "coachBookings/g4"), { ...copy(), price: 140000 }));
    await assertFails(setDoc(d(anon(), "coachBookings/g5"), copy({ payRate: 70000 })));
    const b3 = writeBatch(db);
    b3.set(d(db, "courtBookings/2026-12-09_12_c2"), { date: "2026-12-09", hour: 12, court: 2, group: "g10", kind: "coaching", coachId: "m", productId: "pc", coachFee: 80000, price: 100, status: "pending", source: "online", customerName: "Paolo", phone: "0917", email: "" });
    b3.set(d(db, "busy/2026-12-09_12_c2"), { date: "2026-12-09", hour: 12, court: 2 });
    b3.set(d(db, "coachBookings/g10"), copy({ hour: 12, slots: ["2026-12-09_12_c2"] }));
    await assertFails(b3.commit());
    const b2 = writeBatch(db);
    b2.set(d(db, "courtBookings/2026-12-09_11_c2"), { date: "2026-12-09", hour: 11, court: 2, group: "g8", kind: "coaching", coachId: "m", productId: "pc", coachFee: 999, status: "pending", source: "online", customerName: "Paolo", phone: "0917", email: "" });
    b2.set(d(db, "busy/2026-12-09_11_c2"), { date: "2026-12-09", hour: 11, court: 2 });
    b2.set(d(db, "coachBookings/g8"), copy({ hour: 11, slots: ["2026-12-09_11_c2"], fee: 999 }));
    await assertFails(b2.commit());
    await assertFails(setDoc(d(anon(), "coachBookings/g6"), copy({ coachStatus: "declined" })));
  });
  it("the same coach-hour can't be held twice", async () => {
    await assertFails(setDoc(d(anon(), "busy/2026-12-09_07_km"), { date: "2026-12-09", hour: 7, coachId: "m" }));
  });
  it("cashier sets coach hours (schedules only) but not profiles or payouts", async () => {
    const db = as("cashier", MODS), s = { coachId: "r", days: [1], ranges: [{ from: 6, to: 10 }], autoAccept: true, start: "2026-12-07", end: null, exceptions: {} };
    await assertSucceeds(setDoc(d(db, "coachAvailability/s9"), s));
    await assertSucceeds(setDoc(d(db, "coachPublic/r"), { series: [], updatedAt: serverTimestamp() }, { merge: true }));
    await assertFails(setDoc(d(db, "coachPublic/r"), { series: [], bookable: true }, { merge: true }));
    await assertFails(updateDoc(d(db, "coaches/r"), { intro: "x" }));
    await assertFails(setDoc(d(db, "coachPayouts/p2"), { coachId: "r" }));
    await assertFails(setDoc(d(db, "settings/coaching"), { venueCharge: 0 }));
  });
  it("Permissions can take coach hours away from a cashier", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(d(ctx.firestore() as unknown as Firestore, "settings/permissions"), { matrix: { cashier: { a_coach_avail: "view" } } }); });
    await assertFails(setDoc(d(as("cashier", MODS), "coachAvailability/s9"), { coachId: "r", days: [1], ranges: [], autoAccept: true, start: "2026-12-07", end: null, exceptions: {} }));
  });
  it("admin manages profiles, payouts and the venue charge; coaches read the venue charge", async () => {
    await assertSucceeds(updateDoc(d(as("admin", MODS), "coaches/r"), { intro: "Footwork" }));
    await assertSucceeds(setDoc(d(as("admin", MODS), "coachPayouts/p2"), { coachId: "r" }));
    await assertSucceeds(setDoc(d(as("admin", MODS), "settings/coaching"), { venueCharge: 5000 }));
    await assertSucceeds(getDoc(d(coach(), "settings/coaching")));
  });
  it("cashier still works the venue; owner reads coaches", async () => {
    await assertSucceeds(getDoc(d(as("cashier", MODS), "orders/o1")));
    await assertSucceeds(getDoc(d(as("owner", MODS), "coaches/r")));
    await assertFails(getDoc(d(as("cashier", MODS), "coachPayouts/p1")));
  });
});

describe("Staff schedule rules", () => {
  const P = ["roster/r1", "dutyRoles/d1"];
  it("every crew role reads the schedule", async () => {
    for (const r of ["cashier", "stacker", "admin", "owner"]) for (const p of P) await assertSucceeds(getDoc(d(as(r), p)));
  });
  it("coach-role login cannot read it", async () => {
    for (const p of P) await assertFails(getDoc(d(as("coach"), p)));
  });
  it("admin writes shifts and roles; cashier cannot", async () => {
    for (const p of P) { await assertSucceeds(setDoc(d(as("admin"), p), { x: 1 })); await assertFails(setDoc(d(as("cashier"), p), { x: 1 })); }
  });
});

describe("Payroll rules", () => {
  const MODS = ["core", "payroll", "expenses"];
  const P = ["payroll/settings", "payRates/u1", "timeEntries/t1", "payrollRuns/r1"];
  const seed = (f: (db: Firestore) => Promise<void>) => env.withSecurityRulesDisabled(async (ctx) => { await f(ctx.firestore() as unknown as Firestore); });
  const matrix = (m: Record<string, string>) => seed((db) => setDoc(d(db, "settings/permissions"), { matrix: { admin: m } }));
  beforeEach(() => seed(async (db) => { for (const p of P) await setDoc(d(db, p), { x: 1 }); }));

  it("owner reads and writes payroll; admin, cashier, coach cannot by default", async () => {
    for (const p of P) { await assertSucceeds(getDoc(d(as("owner", MODS), p))); await assertSucceeds(setDoc(d(as("owner", MODS), p), { y: 2 })); }
    for (const r of ["admin", "cashier", "coach"]) for (const p of P) await assertFails(getDoc(d(as(r, MODS), p)));
  });
  it("matrix can give admin view of a_pay: reads, no writes", async () => {
    await matrix({ a_pay: "view" });
    const db = as("admin", MODS);
    for (const p of P) { await assertSucceeds(getDoc(d(db, p))); await assertFails(setDoc(d(db, p), { y: 2 })); }
  });
  it("matrix admin a_pay edit: writes entries and runs, not rates or settings", async () => {
    await matrix({ a_pay: "edit" });
    const db = as("admin", MODS);
    await assertSucceeds(setDoc(d(db, "timeEntries/t2"), { y: 2 }));
    await assertSucceeds(setDoc(d(db, "payrollRuns/r2"), { y: 2 }));
    await assertFails(setDoc(d(db, "payRates/u2"), { y: 2 }));
    await assertFails(setDoc(d(db, "payroll/settings"), { y: 2 }));
  });
  it("matrix admin a_payset edit: writes rates and settings", async () => {
    await matrix({ a_payset: "edit" });
    const db = as("admin", MODS);
    await assertSucceeds(setDoc(d(db, "payRates/u2"), { y: 2 }));
    await assertSucceeds(setDoc(d(db, "payroll/settings"), { y: 2 }));
    await assertFails(setDoc(d(db, "timeEntries/t2"), { y: 2 }));
  });
  describe("locked entries and final runs", () => {
    beforeEach(() => seed(async (db) => { await setDoc(d(db, "timeEntries/t1"), { runId: "r1", from: 840 }); await setDoc(d(db, "payrollRuns/r1"), { status: "final", total: 100 }); }));
    it("entry with runId is locked: no edit, no delete, no clear while the run is final", async () => {
      const db = as("owner", MODS);
      await assertFails(updateDoc(d(db, "timeEntries/t1"), { from: 850 }));
      await assertFails(deleteDoc(d(db, "timeEntries/t1")));
      await assertFails(updateDoc(d(db, "timeEntries/t1"), { runId: null }));
    });
    it("voiding the run and clearing runId in one batch succeeds", async () => {
      const db = as("owner", MODS), b = writeBatch(db);
      b.update(d(db, "payrollRuns/r1"), { status: "void", voidReason: "x" });
      b.update(d(db, "timeEntries/t1"), { runId: null });
      await assertSucceeds(b.commit());
    });
    it("runId cannot be re-pointed", async () => {
      const db = as("owner", MODS), b = writeBatch(db);
      b.update(d(db, "payrollRuns/r1"), { status: "void", voidReason: "x" });
      b.update(d(db, "timeEntries/t1"), { runId: "r2" });
      await assertFails(b.commit());
    });
    it("a final run can only be voided", async () => {
      const db = as("owner", MODS);
      await assertFails(updateDoc(d(db, "payrollRuns/r1"), { total: 1 }));
      await assertSucceeds(updateDoc(d(db, "payrollRuns/r1"), { status: "void", voidReason: "x" }));
      await assertFails(updateDoc(d(db, "payrollRuns/r1"), { voidReason: "y" }));
    });
  });
  it("coach-role login with a_pay view cannot read payRates", async () => {
    await seed((db) => setDoc(d(db, "settings/permissions"), { matrix: { coach: { a_pay: "view" } } }));
    await assertFails(getDoc(d(as("coach", MODS), "payRates/u1")));
  });
  it("no payroll module: owner cannot read", async () => {
    await assertFails(getDoc(d(as("owner", ["core", "expenses"]), "payRates/u1")));
  });
  it("expired payroll module: owner reads, cannot write", async () => {
    const db = env.authenticatedContext("u-x", { t: T, r: "owner", m: { core: FAR, payroll: 1 } }).firestore() as unknown as Firestore;
    await assertSucceeds(getDoc(d(db, "payRates/u1")));
    await assertFails(setDoc(d(db, "payRates/u1"), { y: 2 }));
  });
  it("another tenant's owner cannot read payRates", async () => {
    const db = env.authenticatedContext("u-o2", { t: "other", r: "owner", m: { payroll: FAR } }).firestore() as unknown as Firestore;
    await assertFails(getDoc(d(db, "payRates/u1")));
  });
});

describe("Consignment rules", () => {
  const MODS = ["core", "consignment", "expenses"];
  const seed = (f: (db: Firestore) => Promise<void>) => env.withSecurityRulesDisabled(async (ctx) => { await f(ctx.firestore() as unknown as Firestore); });
  const ctxAs = (r: string, m: Record<string, number>, t = T): Firestore => env.authenticatedContext(`u-${r}`, { t, r, m }).firestore() as unknown as Firestore;
  const move = (o: Record<string, unknown> = {}) => ({ type: "sale", consignorId: "c1", consignorName: "A", productId: "p1", productName: "P", qty: 2, cost: 50, amount: 100, orderId: "o1", orderNo: 1, date: "2026-12-04", dateKey: "2026-12-04", reason: null, payoutId: null, staffId: "u-cashier", staffName: "C", createdAt: serverTimestamp(), ...o });
  const order = { cashierId: "u-cashier", total: 100 };
  beforeEach(() => seed(async (db) => {
    await setDoc(d(db, "consignItems/i1"), { x: 1 });
    await setDoc(d(db, "consignItems/p1"), { consignorId: "c1" });
    await setDoc(d(db, "consignPayouts/y1"), { x: 1 });
    await setDoc(d(db, "consignMoves/m1"), move({ staffId: "u-admin" }));
  }));
  const saleBatch = async (db: Firestore, m: Record<string, unknown>, withOrder = true) => {
    const b = writeBatch(db);
    if (withOrder) b.set(d(db, "orders/o1"), order);
    b.set(d(db, "consignMoves/m2"), m);
    return b.commit();
  };

  it("cashier sale move with its order in the batch succeeds", async () => {
    await assertSucceeds(saleBatch(as("cashier", MODS), move()));
  });
  it("sale move without the order, with a wrong amount, or with payoutId fails", async () => {
    const db = as("cashier", MODS);
    await assertFails(saleBatch(db, move(), false));
    await assertFails(saleBatch(db, move({ amount: 99 })));
    await assertFails(saleBatch(db, move({ payoutId: "x" })));
  });
  it("sale works with consignment expired; delivery does not", async () => {
    const db = ctxAs("cashier", { core: FAR, consignment: 1 });
    await assertSucceeds(saleBatch(db, move()));
    await assertFails(setDoc(d(db, "consignMoves/m3"), move({ type: "delivery", amount: 0, orderId: null })));
  });
  it("cashier delivers; cannot pullout or damage; admin damage with right amount works", async () => {
    const db = as("cashier", MODS), adm = as("admin", MODS);
    await assertSucceeds(setDoc(d(db, "consignMoves/m3"), move({ type: "delivery", amount: 0, orderId: null })));
    await assertFails(setDoc(d(db, "consignMoves/m4"), move({ type: "pullout", amount: 0, orderId: null })));
    await assertFails(setDoc(d(db, "consignMoves/m5"), move({ type: "damage", orderId: null })));
    await assertSucceeds(setDoc(d(adm, "consignMoves/m6"), move({ type: "damage", orderId: null, staffId: "u-admin" })));
    await assertFails(setDoc(d(adm, "consignMoves/m7"), move({ type: "damage", orderId: null, staffId: "u-admin", amount: 1 })));
  });
  it("cashier reads items, cannot write; admin writes", async () => {
    await assertSucceeds(getDoc(d(as("cashier", MODS), "consignItems/i1")));
    await assertFails(setDoc(d(as("cashier", MODS), "consignItems/i2"), { x: 1 }));
    await assertSucceeds(setDoc(d(as("admin", MODS), "consignItems/i2"), { x: 1 }));
  });
  it("payouts: cashier cannot read; admin reads and creates", async () => {
    await assertFails(getDoc(d(as("cashier", MODS), "consignPayouts/y1")));
    await assertSucceeds(getDoc(d(as("admin", MODS), "consignPayouts/y1")));
    await assertSucceeds(setDoc(d(as("admin", MODS), "consignPayouts/y2"), { x: 1 }));
  });
  it("admin may only set payoutId on a move", async () => {
    const db = as("admin", MODS);
    await assertSucceeds(updateDoc(d(db, "consignMoves/m1"), { payoutId: "y1" }));
    await assertFails(updateDoc(d(db, "consignMoves/m1"), { amount: 1 }));
  });
  it("payoutId can't be stamped over another payout; clearing and re-setting works", async () => {
    const db = as("admin", MODS);
    await assertSucceeds(updateDoc(d(db, "consignMoves/m1"), { payoutId: "y1" }));
    await assertFails(updateDoc(d(db, "consignMoves/m1"), { payoutId: "y2" }));
    await assertSucceeds(updateDoc(d(db, "consignMoves/m1"), { payoutId: null }));
    await assertSucceeds(updateDoc(d(db, "consignMoves/m1"), { payoutId: "y2" }));
  });
  describe("void and tighter sale checks", () => {
    const vm = (o: Record<string, unknown> = {}) => move({ type: "void", amount: -100, ...o });
    const voidBatch = async (db: Firestore, m: Record<string, unknown>, voidOrder = true) => {
      const b = writeBatch(db);
      if (voidOrder) b.update(d(db, "orders/o1"), { status: "void", voidedAt: serverTimestamp(), voidReason: "x" });
      b.set(d(db, "consignMoves/m2"), m);
      return b.commit();
    };
    const seedOrder = () => seed((db) => setDoc(d(db, "orders/o1"), { cashierId: "u-cashier", total: 100, subtotal: 100, items: [], status: "paid" }));
    it("void with negative amount and the order voided in the batch succeeds", async () => {
      await seedOrder();
      await assertSucceeds(voidBatch(as("cashier", MODS), vm()));
    });
    it("void with positive amount, or without the order status change, fails", async () => {
      await seedOrder();
      await assertFails(voidBatch(as("cashier", MODS), vm({ amount: 100 })));
      await assertFails(voidBatch(as("cashier", MODS), vm(), false));
    });
    it("sale against an order that already existed fails", async () => {
      await seedOrder();
      await assertFails(setDoc(d(as("cashier", MODS), "consignMoves/m2"), move()));
    });
    it("sale with a consignorId that is not the item's fails", async () => {
      await assertFails(saleBatch(as("cashier", MODS), move({ consignorId: "c2" })));
    });
    it("non-integer qty fails", async () => {
      await assertFails(saleBatch(as("cashier", MODS), move({ qty: 1.5, amount: 75 })));
    });
    it("cashier cannot set payoutId, write payouts or consignors", async () => {
      const db = as("cashier", MODS);
      await assertFails(updateDoc(d(db, "consignMoves/m1"), { payoutId: "y1" }));
      await assertFails(setDoc(d(db, "consignPayouts/y2"), { x: 1 }));
      await assertFails(setDoc(d(db, "consignors/c9"), { x: 1 }));
    });
    it("admin cannot write items with consignment expired", async () => {
      await assertFails(setDoc(d(ctxAs("admin", { core: FAR, consignment: 1 }), "consignItems/i2"), { x: 1 }));
    });
  });
  it("another tenant's owner cannot read moves", async () => {
    await assertFails(getDoc(d(ctxAs("owner", { core: FAR, consignment: FAR }, "other"), "consignMoves/m1")));
  });
});
