// Demo session + sample data for `vite --mode demo` visual checks only (never in production builds).
import { disableNetwork, doc, Timestamp, writeBatch } from "firebase/firestore";
import { dateKey, isoPlus, splitByShare, todayISO, ymAdd, type LostDoc } from "@pm/shared";
import { db } from "./firebase/init";
import { useSession } from "./stores/session";
import { useDevice } from "./features/devices/deviceSession";
import { useLive } from "./data/live";
import { useOP } from "./data/openplay";
import { demo as ledgerDemo, useLedger } from "./data/ledger";
import { useBK } from "./data/bookings";
import { seedOpenPlay } from "./demoOpenPlay";
import { DEMO_ADJUSTMENTS, DEMO_PAY_SETTINGS, DEMO_PEOPLE, demoEntries, demoRates } from "./demoPayroll";

/** ?shot=1842 sets the clock, so product screenshots tell the right time. */
function setClock(hhmm: string) {
  const R = Date, t = new R(); t.setHours(+hhmm.slice(0, 2), +hhmm.slice(2), 0, 0);
  const off = t.getTime() - R.now();
  globalThis.Date = class extends R { constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(R.now() + off); } static override now() { return R.now() + off; } } as DateConstructor;
}
const SEED_V = "4";
const SRC = ["Friend", "Facebook", "Reclub", "Instagram", "Walked by", "Friend", "TikTok", "Event"];
/** New players n0–n79: one joins about every 5 days of the sample year, and keeps coming less and less (cohorts, journey, sources). */
const newbies = () => Array.from({ length: 80 }, (_, j) => ({ id: `n${j}`, name: `${["Ali", "Bo", "Cy", "Di", "Ed", "Fe", "Gil", "Hal", "Ivy", "Jo"][j % 10]} ${["Abad", "Bayani", "Cruz", "Dizon", "Estrada", "Flores", "Garcia", "Hizon"][j % 8]}`, balance: 0, creditLimit: 0, light: true, active: true, source: SRC[j % SRC.length], phone: `0917 600 ${String(1000 + j)}` }));
/** Demo customers c7–c40 the sample sales point at (c7 expires in 7 days, c8 was last seen 26 days ago). */
const demoCustomers = (T: string) => ["Rosa Diaz", "Toni Uy", "Liza Go", "Mark Sy", "Nina Cruz", "Owen Tan", "Pia Lim", "Raul Ong", "Sara Co", "Tim Yap", "Uma Reyes", "Vic Lao", "Wally Chua", "Xian Ko", "Yna Dee", "Zeny Bo",
  "Abel Ty", "Bea Sia", "Cora Ng", "Dino Lu", "Emy Ching", "Fil Wong", "Gina Tiu", "Hugo See", "Iris Lao", "Jojo Pua", "Kiko Dy", "Lani Uy", "Moy Go", "Nora Sy", "Ollie Ang", "Pepe Lim", "Quin Co", "Rhea Tan"]
  .map((name, i) => ({ id: `c${i + 7}`, name, balance: 0, creditLimit: 200000, ...(i === 0 ? { memberId: "PM-00011", memberNo: 11, planName: "Monthly membership", expiresOn: isoPlus(T, 7), isMember: true } : i === 1 ? { memberId: "PM-00012", memberNo: 12, planName: "Annual membership", expiresOn: isoPlus(T, 200), isMember: true } : {}) }));

/** 400 days of sample sales, shifts and bookings in the offline cache of the fake demo project, for Analytics and the Business Owner tab. */
function seedMonth() {
  void disableNetwork(db);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, C = (n: string, id: string) => doc(db, "companies", "pkl", n, id);
  const T = todayISO(), ym = T.slice(0, 7), CASH = ["Ana", "Jun", "Bea"], at = (d: string, h: number) => Date.parse(`${d}T${String(h).padStart(2, "0")}:00:00+08:00`);
  let junVoids = 0, lateN = 0, awayN = 0, noShows = 0;
  for (let k = 0; k < 400; k++) {
    const d = isoPlus(T, -k), dk = d.replaceAll("-", ""), w = new Date(`${d}T00:00`).getDay(), wk = w === 0 || w === 6 ? 1.6 : w === 5 ? 1.3 : 1, b = writeBatch(db), thisMonth = d.startsWith(ym), shiftId = `sh${dk}`;
    b.set(C("shifts", shiftId), { dateKey: dk, status: "closed", openedByName: CASH[k % 3], openedAt: Timestamp.fromMillis(at(d, 7)), closedAt: Timestamp.fromMillis(at(d, 23)) });
    // c8 stops coming 26 days ago; the rest are spread over c1–c40, about 60% of sales have a customer
    const cust = () => (k === 26 ? "c8" : rnd() >= 0.6 ? null : rnd() < 0.3 ? `n${Math.min(79, Math.floor(k / 5) + Math.floor(rnd() ** 3 * 30))}` : rnd() < 0.15 ? `c${[1, 2, 3, 4, 7][Math.floor(rnd() * 5)]}` : `c${9 + Math.floor(rnd() * 32)}`);
    let n = 0;
    const order = (id: string, name: string, productId: string, total: number, x: Record<string, unknown> = {}, line: object = {}) => {
      if (!total) return; const cid = cust(), t = at(d, 7) + Math.round(({ c: 2, k: 3, o: 8, w: 4, it: 6, gat: 9 }[id] ?? 5) * 36e5);
      b.set(C("orders", `${dk}${id}`), { dateKey: dk, orderNo: `${dk}-D-${String(10 + n).padStart(4, "0")}`, createdAt: Timestamp.fromMillis(t), status: "paid", subtotal: total, total, payment: { method: rnd() > 0.5 ? "cash" : "gcash_maya" }, cashierName: CASH[(k + n++) % 3], shiftId, ...(cid ? { customerId: cid } : {}),
        items: [{ name, productId, qty: Math.max(1, Math.round(total / 6000)), lineTotal: total, ...line }], ...x });
    };
    order("c", "Court Rental", "cr", Math.round((7 + rnd() * 5) * wk) * 50000);
    if (w !== 1) { const q = Math.round(1 + rnd() * 3); order("k", "Private Coaching", "pc", q * 100000, {}, { qty: q, modifiers: [], coach: rnd() < 0.55 ? { id: "dk-migs", name: "Coach Migs", fee: 50000, hours: 1 } : { id: "dk-ria", name: "Coach Ria", fee: 50000, hours: 1 } }); }
    if (!k || [2, 4, 6].includes(w)) { const n = Math.round(24 + rnd() * 12); order("o", "Open Play", "op", n * 15000, { openPlay: { key: `${dk}_E1_x` } }); if (k < 60) for (let i = 0; i < n; i++) b.set(C("openPlayPaid", `${dk}_${i}`), { dateKey: dk, session: k ? `E1-${dk}` : "E1", label: w === 6 ? "Saturday Open Play" : w === 2 ? "Tuesday Open Play" : "Thursday Open Play", payMethod: rnd() > 0.95 ? "voucher" : "cash", name: `P${Math.floor(rnd() * 70)}` }); }
    (["w", "it", "gat"] as const).forEach((p, i) => order(p, ["Bottled Water", "Iced Tea", "Gatorade Blue Bolt"][i]!, p, Math.round((6 + rnd() * 10) * wk) * [2500, 6000, 7500][i]!));
    if (k % 11 === 0) order("dc", "Court Rental", "cr", 40000, { subtotal: 50000, discountAmount: 10000, discount: { reason: "Senior/PWD 20%" } });
    // a court rental with a drink in the same sale; a membership sale now and then; Ladies' Night free passes on Tuesdays at 7 PM
    if (k % 2 === 0) order("cw", "Court Rental", "cr", 57500, { items: [{ name: "Court Rental 1 hr", productId: "cr", qty: 1, lineTotal: 50000 }, { name: "Gatorade Blue Bolt", productId: "gat", qty: 1, lineTotal: 7500 }] });
    if (k % 4 === 1) order("m", "Monthly membership", "mplan_m", 50000, {}, { categoryId: "membership", qty: 1 });
    if (w === 2 && k < 120) for (let i = 0; i < 4 + (k % 3); i++) b.set(C("voucherUses", `lad${dk}_${i}`), { dateKey: dk, code: `LADIES-${dk}${i}`, value: 15000, createdAt: Timestamp.fromMillis(at(d, 19) + i * 6e4) });
    if (k % 30 === 3) b.set(C("expenses", `mk${dk}`), { dateKey: dk, date: d, status: "paid", category: "Marketing", amount: 800000, paid: 800000 });
    // Jun voids 11 sales this month, one of them after his shift closed (a refund); Ana and Bea void now and then
    const voids = thisMonth && junVoids < 11 ? (junVoids < 5 ? 2 : 1) : k % 9 === 0 ? 1 : 0;
    for (let v = 0; v < voids && (!thisMonth || junVoids < 11); v++) {
      const jun = thisMonth, late = jun && k === 2 && v === 0, t = at(d, 10 + v * 3);
      b.set(C("orders", `${dk}v${v}`), { dateKey: dk, orderNo: `${dk}-D-${String(90 + v).padStart(4, "0")}`, createdAt: Timestamp.fromMillis(t), status: "void", voidReason: jun ? "Wrong item" : "Customer changed mind", voidedAt: Timestamp.fromMillis(late ? at(d, 23) + 11 * 36e5 : t + 6e5), subtotal: 18000, total: 18000,
        payment: { method: "cash" }, cashierName: jun ? "Jun" : CASH[k % 2 ? 0 : 2], shiftId, items: [{ name: "Nachos Supreme", productId: "nach", qty: 1, lineTotal: 18000 }] });
      if (jun) junVoids++;
    }
    if (k < 100) for (let h = 7; h < 22; h++) for (let c = 1; c <= 4; c++) if (!([1, 3, 5].includes(w) && h >= 16 && h < 20) && rnd() < [.4, .55, .6, .4, .25, .18, .15, .2, .3, .5, .78, .92, .95, .85, .6][h - 7]! * (wk > 1 ? 1 : 0.8)) {
      const ns = thisMonth && k > 0 && noShows < 14 && h >= 17 && c === 2 && (noShows++, true);
      b.set(C("courtBookings", `${d}_${h}_c${c}`), { date: d, hour: h, court: c, status: "paid", kind: rnd() > 0.85 ? "coaching" : "rental", createdAt: Timestamp.fromMillis(at(d, h) - Math.round(rnd() ** 2 * 6 * 864e5 + 18e5)), ...(ns ? { noShow: { at: Timestamp.fromMillis(at(d, h) + 9e5), by: "demo", byName: "Ana" } } : {}) });
    }
    // court time lost this month: 6 late cancellations, 22 requests turned away because courts were full
    if (thisMonth && k > 0) {
      if (lateN < 6 && k % 3 === 0) { b.set(C("bookingLost", `late${dk}`), { kind: "cancelled", date: d, dateKey: dk, hour: 18, hours: 2, court: 3, courts: 1, customerId: null, customerName: "Walk-in", source: "phone", reason: "Customer cancelled", leadHours: 3 + lateN * 2, value: 100000, orderId: null }); lateN++; }
      for (let j = 0; j < (w === 0 || w === 6 ? 3 : 1) && awayN < 22; j++, awayN++) b.set(C("bookingLost", `away${dk}_${j}`), { kind: "turned_away", date: d, dateKey: dk, hour: 18 + j, hours: 1, court: null, courts: 1, customerId: null, customerName: null, source: "phone", reason: null, leadHours: 2, value: 50000, orderId: null });
    }
    if (k % 6 === 0) b.set(C("expenses", `x${dk}`), { dateKey: dk, date: d, status: "paid", category: "Utilities", amount: 1425000, paid: 1425000 });
    if (k % 9 === 0) b.set(C("restocks", `r${dk}`), { dateKey: dk, date: d, status: "active", total: 620000, items: [{ productId: "w", unitCost: 1200 }, { productId: "it", unitCost: 3100 }, { productId: "gat", unitCost: 4400 }] });
    b.commit().catch(() => {});
  }
  // bookings already made for the next 70 days, thinning out further ahead (Next 3 months, Expected demand)
  for (let k = 1; k <= 70; k++) {
    const d = isoPlus(T, k), b = writeBatch(db), keep = 0.55 * Math.exp(-k / 6) + 0.04;
    for (let h = 7; h < 22; h++) for (let c = 1; c <= 4; c++) if (rnd() < keep * (h >= 17 ? 1.6 : 0.6)) b.set(C("courtBookings", `${d}_${h}_c${c}`), { date: d, hour: h, court: c, status: "reserved", kind: "rental", createdAt: Timestamp.fromMillis(Date.now() - Math.round(rnd() * 3 * 864e5)) });
    b.commit().catch(() => {});
  }
  // saved month summaries were built from the old sample; drop them so they rebuild
  const rb = writeBatch(db); for (let i = 0; i <= 14; i++) rb.delete(C("reports", `m_${ymAdd(ym, -i).replace("-", "")}`)); rb.commit().catch(() => {});
  localStorage.setItem("pm-demo-month", `${T}:${SEED_V}`);
}

/** ?loyalty: paid Open Plays for the stamp cards. Juan has a full card, Ben doesn't. */
function seedLoyalty() {
  void disableNetwork(db);
  const b = writeBatch(db);
  ([["c1", 12], ["c3", 4]] as const).forEach(([cid, n]) => { for (let i = 0; i < n; i++) b.set(doc(db, "companies", "pkl", "orders", `loy-${cid}-${i}`), { orderNo: `20261120-P1-${1000 + i}`, customerId: cid, loyalty: true, status: "paid", total: 15000, payment: { method: "cash" }, openPlay: { key: `k${i}`, label: "Open Play" }, items: [{ name: "Open Play", qty: 1 }], createdAt: Timestamp.fromMillis(Date.now() - (i + 1) * 864e5) }); });
  ["c1", "c3"].forEach((cid) => b.set(doc(db, "companies", "pkl", "settlements", `loy-${cid}`), { customerId: cid, allocations: [], amount: 15000, method: "cash", referenceNo: null, status: "active", createdAt: Timestamp.fromMillis(Date.now() - 9 * 864e5) }));
  b.set(doc(db, "companies", "pkl", "vouchers", "LP-DEMO2"), { code: "LP-DEMO2", customerId: "c1", source: "loyalty", status: "unused", uses: 0, maxUses: 1, expires: isoPlus(todayISO(), 20) });
  b.commit().catch(() => {});
}

/** Investors module sample data, written once to the offline cache (owner edits stay across reloads). */
function seedInvestors(openedOn: string) {
  if (localStorage.getItem("pm-demo-investors") === "1") return;
  void disableNetwork(db);
  const b = writeBatch(db), C = (n: string, id: string) => doc(db, "companies", "pkl", n, id), T = todayISO(), ym = T.slice(0, 7), ago = (d: number) => isoPlus(openedOn, -d);
  const inv = [{ id: "dv-maria", name: "Maria Santos", share: 60, isOwner: true }, { id: "dv-paolo", name: "Paolo Reyes", share: 25, isOwner: false }, { id: "dv-jen", name: "Jen Lim", share: 15, isOwner: false }];
  inv.forEach((i) => b.set(C("investors", i.id), { name: i.name, share: i.share, isOwner: i.isOwner, note: null, active: true }));
  const cap: [string, string, number, string][] = [["dv-k1", "dv-maria", 150000000, ago(45)], ["dv-k2", "dv-paolo", 75000000, ago(40)], ["dv-k3", "dv-jen", 45000000, ago(40)], ["dv-k4", "dv-maria", 30000000, isoPlus(openedOn, 120)]];
  cap.forEach(([id, investorId, amount, date]) => b.set(C("capital", id), { investorId, amount, date, note: null, status: "active" }));
  const byMonth: Record<string, number> = {};
  ([[2, 6000000], [1, 4500000]] as const).forEach(([back, total], i) => {
    const date = `${ymAdd(ym, -back)}-05`; byMonth[date.slice(0, 7).replace("-", "")] = total;
    b.set(C("payouts", `dv-p${i}`), { date, dateKey: date.replaceAll("-", ""), total, accountId: null, accountName: null, lines: splitByShare(total, inv), note: null, status: "active", ledgerEntryId: null });
  });
  const assets: [string, string, string, number, string, number][] = [
    ["dv-a1", "Building fit-out", "Building", 120000000, ago(30), 120], ["dv-a2", "Court surfaces (4)", "Courts", 80000000, ago(20), 84], ["dv-a3", "LED court lights", "Lights", 35000000, ago(15), 60],
    ["dv-a4", "Ball machine", "Equipment", 9500000, isoPlus(T, -150), 36], ["dv-a5", "POS tablet", "Tech", 2800000, isoPlus(T, -90), 36]];
  assets.forEach(([id, name, category, cost, boughtOn, lifeMonths]) => b.set(C("assets", id), { name, category, cost, boughtOn, lifeMonths, disposedOn: null, accountId: null }));
  b.set(C("loans", "dv-l1"), { lender: "BDO", principal: 100000000, ratePct: 9, startOn: ago(35), termMonths: 36, note: "Fit-out loan", prepay: [] });
  ([["dv-t1", ymAdd(ym, -1), 1850000, "Percentage tax"], ["dv-t2", ymAdd(ym, -2), 1720000, "Percentage tax"], ["dv-t3", openedOn.slice(0, 7), 1200000, "Local"]] as const)
    .forEach(([id, month, amount, kind]) => b.set(C("taxes", id), { month, amount, kind, note: kind === "Local" ? "Business permit" : null }));
  b.set(C("settings", "goals"), { monthlyIncome: 45000000, utilizationPct: 60, marginPct: 20, capitalTotal: 300000000, capitalChangedOn: isoPlus(openedOn, 120), payoutsByMonth: byMonth });
  b.commit().catch(() => {});
  localStorage.setItem("pm-demo-investors", "1");
}

/** Coaches demo: three coaches, their schedules, and this week's coaching bookings (coach-safe copies). */
function seedCoaches() {
  void disableNetwork(db);
  const b = writeBatch(db), C = (n: string, id: string) => doc(db, "companies", "pkl", n, id), T = todayISO(), mon = isoPlus(T, -((new Date(`${T}T00:00`).getDay() + 6) % 7));
  const S = (id: string, coachId: string, name: string | null, days: number[], ranges: { from: number; to: number }[], autoAccept: boolean, color: string, x: Record<string, unknown> = {}) =>
    b.set(C("coachAvailability", id), { coachId, name, days, ranges, autoAccept, start: isoPlus(mon, -14), end: isoPlus(mon, 84), color, exceptions: {}, ...x });
  S("dsa1", "dk-migs", "Weekday mornings", [1, 3, 5], [{ from: 7, to: 10 }, { from: 18, to: 20 }], true, "#15803d", { exceptions: { [isoPlus(mon, 16)]: { ranges: [{ from: 8, to: 10 }], autoAccept: false } } });
  S("dsa2", "dk-migs", "Weekend afternoons", [6, 0], [{ from: 14, to: 18 }], false, "#0f766e", { end: null });
  S("dsa3", "dk-ria", "Evenings", [1, 2, 3, 4, 5], [{ from: 15, to: 21 }], false, "#7c3aed", { exceptions: { [isoPlus(mon, 5)]: { off: true } } });
  const B = (id: string, coachId: string, d: number, hour: number, hours: number, court: number, clientName: string, product: string, coachStatus: string, fee: number) =>
    b.set(C("coachBookings", id), { coachId, date: isoPlus(mon, d), hour, hours, court, slots: [], product, clientName, note: null, coachStatus, answeredBy: null, answeredByName: coachStatus === "accepted" ? "Coach Migs" : null, answeredAt: null, fee, createdAt: Timestamp.now() });
  b.set(C("settings", "coaching"), { venueCharge: 10000 });
  b.set(C("coaches", "dk-migs"), { name: "Coach Migs", uid: "demo", email: "migs@gmail.com", active: true, bookable: true, intro: "PPR-certified. Beginners and dinking drills.", color: "#15803d" });
  B("dcb1", "dk-migs", 0, 7, 1, 2, "Andrea Santos", "Private lesson", "accepted", 70000);
  B("dcb2", "dk-migs", 2, 7, 1, 2, "Andrea Santos", "Private lesson", "accepted", 70000);
  B("dcb3", "dk-migs", 2, 8, 1, 2, "Paolo Cruz", "Private lesson", "pending", 70000);
  B("dcb4", "dk-migs", 5, 14, 2, 1, "Bea Ramos", "Semi-private", "pending", 70000);
  B("dcb5", "dk-ria", 1, 17, 1, 3, "Kim Lim", "Private lesson", "accepted", 80000);
  B("dcb6", "dk-ria", 3, 17, 1, 3, "Kim Lim", "Private lesson", "accepted", 80000);
  B("dcb7", "dk-ria", 3, 18, 1, 3, "Gio Go", "Private lesson", "accepted", 80000);
  void b.commit();
}

/** Written once into the offline cache (network is already off in demo). Staff docs carry the designations. */
function seedPayroll() {
  const b = writeBatch(db), C = (n: string, id: string) => doc(db, "companies", "pkl", n, id), ts = Timestamp.now();
  b.set(C("payroll", "settings"), { period: "semi", ...DEMO_PAY_SETTINGS, updatedAt: ts });
  DEMO_PEOPLE.forEach((p) => {
    b.set(C("staff", p.id), { name: p.name, username: p.name.toLowerCase().replace(/\W+/g, "."), role: p.id === "u-jun" ? "admin" : "cashier", active: true, designation: p.designation, coachId: p.coachId ?? null });
  });
  demoRates().forEach(({ personId, ...r }) => b.set(C("payRates", personId), { ...r, updatedAt: ts }));
  demoEntries().forEach((e, i) => b.set(C("timeEntries", `demo-te-${i}`), { ...e, createdBy: "demo", createdAt: ts, updatedAt: ts }));
  b.set(C("payrollRuns", "demo-run"), { periodStart: "2026-11-16", periodEnd: "2026-11-30", status: "draft", adjustments: DEMO_ADJUSTMENTS, lines: [], total: 0, createdBy: "demo", createdAt: ts, updatedAt: ts });
  b.commit().catch(() => {});
}

/** Consignment ledger in the offline cache: deliveries, sales with their orders, a damage and a final payout whose expense isn't paid yet.
 * Owed ₱21,400 (Marco ₱15,600, Court Kicks ₱4,200, Dink ₱1,600), ₱6,000 for payment, 14 items in stock, as in the mockup. */
function seedConsign() {
  const b = writeBatch(db), C = (n: string, id: string) => doc(db, "companies", "pkl", n, id), T = todayISO();
  const who = { mr: "Marco Reyes", ck: "Court Kicks PH", da: "Dink Apparel" } as const;
  const item = { joola: ["Joola Perseus 16mm", "mr", 300000, 450000], vang: ["Selkirk Vanguard Power Air", "mr", 480000, 650000], asics: ["Asics Gel-Renma, size 9", "ck", 420000, 520000], shirt: ["Dri-fit shirt, black – M", "da", 40000, 60000] } as const;
  let n = 0;
  const mv = (type: "delivery" | "sale" | "damage", pid: keyof typeof item, qty: number, ago: number, x: { reason?: string; payoutId?: string; staff?: string } = {}) => {
    const [productName, cid, cost, price] = item[pid], date = isoPlus(T, -ago), dk = date.replaceAll("-", ""), id = `demo-cm-${++n}`, line = { productId: pid, productName, consignorId: cid, consignorName: who[cid], qty, cost };
    let orderId: string | null = null, orderNo: string | null = null;
    if (type === "sale") {
      orderId = `demo-co-${n}`; orderNo = `${dk}-D-${String(140 + n).padStart(4, "0")}`;
      b.set(C("orders", orderId), { dateKey: dk, orderNo, createdAt: Timestamp.fromMillis(Date.parse(`${date}T15:12:00+08:00`)), status: "paid", subtotal: qty * price, total: qty * price, discount: null, discountAmount: 0, payment: { method: "cash" }, cashierName: x.staff ?? "Ana", customerName: null,
        items: [{ lineId: "a", productId: pid, name: productName, categoryId: "merch", unitPrice: price, qty, modifiers: [], note: null, lineTotal: qty * price }], consign: [line] });
    }
    b.set(C("consignMoves", id), { type, ...line, amount: type === "delivery" ? 0 : qty * cost, orderId, orderNo, date, dateKey: dk, reason: x.reason ?? null, payoutId: x.payoutId ?? null, staffId: "demo", staffName: x.staff ?? "Ana", createdAt: Timestamp.fromMillis(Date.parse(`${date}T15:12:00+08:00`)) });
    return id;
  };
  mv("delivery", "joola", 7, 24); mv("delivery", "vang", 3, 24); mv("delivery", "asics", 3, 20, { staff: "Ken" }); mv("delivery", "shirt", 12, 15, { staff: "Ken" });
  const paidLine = mv("sale", "joola", 2, 22, { payoutId: "demo-cp-1" });
  mv("sale", "joola", 1, 6); mv("sale", "vang", 2, 3); mv("sale", "joola", 1, 0);
  mv("sale", "asics", 1, 2, { staff: "Ken" }); mv("sale", "shirt", 1, 10); mv("sale", "shirt", 2, 5);
  mv("damage", "shirt", 1, 1, { reason: "Torn on display", staff: "Ken" });
  const upTo = isoPlus(T, -4), ts = Timestamp.now();
  b.set(C("consignPayouts", "demo-cp-1"), { consignorId: "mr", consignorName: who.mr, upTo, upToKey: upTo.replaceAll("-", ""), moveIds: [paidLine], adjustments: [], linesTotal: 600000, total: 600000, status: "final", expenseId: "demo-ce-1", createdBy: "demo", createdByName: "Maria", createdAt: ts, updatedAt: ts, finalizedAt: ts });
  b.set(C("expenses", "demo-ce-1"), { date: upTo, dateKey: upTo.replaceAll("-", ""), dueDate: isoPlus(T, 3), dueKey: isoPlus(T, 3).replaceAll("-", ""), category: "Consignment payouts", payee: who.mr, description: `Consignment up to ${upTo}, 1 line`, amount: 600000, paid: 0, status: "unpaid", source: "consign_payout", payoutId: "demo-cp-1", refNo: null, note: null, createdBy: "demo", createdByName: "Maria", createdAt: ts, updatedAt: ts });
  b.commit().catch(() => {});
}

export function startDemo() {
  seedCoaches();
  seedPayroll();
  seedConsign();
  if (location.search.includes("loyalty")) seedLoyalty();
  seedInvestors(isoPlus(todayISO(), -425));
  const shot = new URLSearchParams(location.search).get("shot");
  if (shot && /^\d{4}$/.test(shot)) setClock(shot);
  // once a day (or on every ?shot), the first visit to Analytics seeds the sample year
  if (location.pathname.endsWith("a_an") && (shot || localStorage.getItem("pm-demo-month") !== `${todayISO()}:${SEED_V}`)) seedMonth();
  const now = Date.now(), day = 86_400_000, s = (ms: number) => Math.floor(ms / 1000);
  const mods = ["core", "accounts", "openPlay", "queuing", "bookings", "vouchers", "inventory", "consignment", "analytics", "expenses", "coaches", "membership", "loyalty", "ledger", "investor", "ownerAnalytics", "growth", "payroll"];
  useSession.setState({
    loading: false,
    user: { uid: "demo", email: "maria@pkl.pos" } as never,
    claims: { t: "pkl", r: new URLSearchParams(location.search).has("admin") ? "admin" : new URLSearchParams(location.search).has("coach") ? "coach" : new URLSearchParams(location.search).has("superadmin") ? "superadmin" : "owner", lv: 1, m: Object.fromEntries(mods.map((m) => [m, s(now + (m === "openPlay" && !location.search.includes("shot") ? 5 : 40) * day)])), lim: { courts: 4 } },
    license: { status: "active", packageName: "POS Pro", version: 3, limits: { staff: 10, courts: 4, devices: 3 }, modules: Object.fromEntries(mods.map((m) => [m, { expiresAt: now + (m === "openPlay" && !location.search.includes("shot") ? 5 : 40) * day }])) },
    coachId: "dk-migs",
    branding: { name: location.search.includes("shot") ? "Riverside Pickleball" : "PKL Pickleball" },
  });
  const ts = (ms: number) => ({ toMillis: () => ms });
  const P = (id: string, name: string, cat: string, price: number, x: Record<string, unknown> = {}) => ({ id, name, categoryId: cat, price, available: true, active: true, ...x });
  useLive.setState({
    tenant: "pkl",
    coaches: [
      { id: "dk-migs", name: "Coach Migs", uid: "demo", email: "migs@gmail.com", active: true, bookable: true, intro: "PPR-certified. Beginners and dinking drills.", color: "#15803d" },
      { id: "dk-ria", name: "Coach Ria", uid: null, email: "", active: true, bookable: true, intro: "Competitive play and footwork.", color: "#7c3aed" },
      { id: "dk-paolo", name: "Coach Paolo", uid: null, email: "", active: true, bookable: false, intro: "", color: "#0a63f6" },
    ],
    categories: [{ id: "drinks", name: "Drinks" }, { id: "beer", name: "Beer" }, { id: "food", name: "Food" }, { id: "snacks", name: "Snacks" }, { id: "court", name: "Court services" }, { id: "merch", name: "Merch" }, { id: "membership", name: "Membership" }, { id: "events", name: "Tournaments", stream: "events" }],
    products: [
      P("w", "Bottled Water", "drinks", 2500, { trackStock: true, stockQty: 48, favorite: true, memberPrice: 2000 }), P("it", "Iced Tea", "drinks", 6000, { favorite: true }), P("gat", "Gatorade Blue Bolt", "drinks", 7500, { trackStock: true, stockQty: 3, lowStockThreshold: 5, favorite: true }),
      P("cof", "Iced Coffee", "drinks", 9500, { modifierGroupIds: ["sz"], favorite: true }), P("sml", "San Miguel Light", "beer", 8000, { trackStock: true, stockQty: 0, favorite: true }), P("rh", "Red Horse", "beer", 9000, { trackStock: true, stockQty: 20, lastCost: 6500 }), P("grip", "Overgrip", "court", 12000, { trackStock: true, stockQty: 15, lastCost: 7000 }),
      P("nach", "Nachos Supreme", "snacks", 18000, { favorite: true }), P("wing", "Chicken Wings, 6 pcs", "food", 28000, { favorite: true }), P("sisig", "Pork Sisig", "food", 22000),
      P("pad", "Paddle Rental", "court", 10000, { modifierGroupIds: ["brand"], favorite: true }), P("balls", "Balls, 3 pack", "court", 15000, { trackStock: true, stockQty: 12, lastCost: 9800 }),
      P("cr", "Court Rental 1 hr", "court", 50000, { favorite: true }), P("tee", "PKL Dri-fit Tee", "merch", 65000, { available: false }),
      P("tourn", "Tournament entry", "events", 80000),
      P("joola", "Joola Perseus 16mm", "merch", 450000, { trackStock: true, stockQty: 3 }), P("vang", "Selkirk Vanguard Power Air", "merch", 650000, { trackStock: true, stockQty: 1 }),
      P("asics", "Asics Gel-Renma, size 9", "merch", 520000, { trackStock: true, stockQty: 2 }), P("shirt", "Dri-fit shirt, black – M", "merch", 60000, { trackStock: true, stockQty: 8, variant: { group: "Dri-fit shirt, black", label: "M" } }),
      P("shirt-l", "Dri-fit shirt, black – L", "merch", 60000, { trackStock: true, stockQty: 4, variant: { group: "Dri-fit shirt, black", label: "L" } }),
      P("shirt-xl", "Dri-fit shirt, black – XL", "merch", 60000, { trackStock: true, stockQty: 2, variant: { group: "Dri-fit shirt, black", label: "XL" } }),
      ...([["XS", 3], ["S", 0], ["M", 5], ["L", 2], ["XL", 4], ["2XL", 0]] as const).map(([l, q]) => P(`pbs-${l}`, `Pickleball Shirt – ${l}`, "merch", l === "2XL" ? 65000 : 60000, { trackStock: true, stockQty: q, lowStockThreshold: 2, variant: { group: "Pickleball Shirt", label: l } })),
      P("mplan_m", "Monthly membership", "membership", 50000, { membershipPlanId: "m", memLenN: 1, memLenU: "months" }),
      P("pc", "Private Coaching", "court", 100000, { type: "package", needsCoach: true, coachFee: 50000, components: [{ productId: "cr", name: "Court Rental 1 hr", categoryId: "court", qty: 1, price: 50000, track: false }] }),
    ],
    consignors: [{ id: "mr", name: "Marco Reyes", contact: "0917 555 0101", note: null, active: true }, { id: "ck", name: "Court Kicks PH", contact: "Viber group", note: null, active: true }, { id: "da", name: "Dink Apparel", contact: "dink.apparel@example.com", note: null, active: true }],
    consign: { joola: { consignorId: "mr", consignorName: "Marco Reyes", cost: 300000, active: true }, vang: { consignorId: "mr", consignorName: "Marco Reyes", cost: 480000, active: true },
      asics: { consignorId: "ck", consignorName: "Court Kicks PH", cost: 420000, active: true }, shirt: { consignorId: "da", consignorName: "Dink Apparel", cost: 40000, active: true } },
    groups: [
      { id: "sz", name: "Size", selection: "single", required: true, options: [{ id: "r", name: "Regular", priceDelta: 0 }, { id: "l", name: "Large", priceDelta: 2000 }] },
      { id: "brand", name: "Paddle brand", selection: "single", required: false, options: [{ id: "j", name: "Joola", priceDelta: 0 }, { id: "s", name: "Selkirk", priceDelta: 5000 }] },
      { id: "coach", name: "Coach", selection: "single", required: true, options: [{ id: "a", name: "Coach Ana", priceDelta: 0 }, { id: "b", name: "Coach Ben", priceDelta: 0 }, { id: "r", name: "Coach Ria", priceDelta: 0 }] },
    ],
    customers: [
      { id: "c1", name: "Juan dela Cruz", nickname: "JD", reclubHandle: "juandc", phone: "0917 555 0101", level: "Low Intermediate", pref: "near", balance: 185000, creditLimit: 200000, memberId: "PM-00003", memberNo: 3, planName: "Monthly membership", expiresOn: "2026-12-10", isMember: true },
      { id: "c2", name: "Maria Santos", reclubName: "Mia S", level: "Advanced", balance: 0, creditLimit: 200000 },
      { id: "c3", name: "Ben Reyes", level: "Novice", balance: 42000, creditLimit: 200000, memberId: "PM-00001", memberNo: 1, expiresOn: "2026-11-01", planName: "Monthly membership" },
      { id: "c4", name: "Ana Lim", balance: 0, credit: 15000, creditLimit: 200000 },
      // added at checkout (light), with where they heard about us
      { id: "c5", name: "Lito Ramos", phone: "0918 300 4000", light: true, source: "Facebook", balance: 0, creditLimit: 0, active: true },
      { id: "c6", name: "Grace Tan", phone: null, light: true, source: "Friend", balance: 0, creditLimit: 0, active: true },
      ...demoCustomers(todayISO()), ...newbies(),
    ] as never, memberLast: 3,
    settings: { openedOn: isoPlus(todayISO(), -425), membershipEnabled: true, loyaltyEnabled: true, cardEnabled: true, venueName: "PKL Pickleball", receiptFooter: "Salamat! See you on the court.", discountPresets: [{ id: "snr", label: "Senior/PWD 20%", type: "percent", value: 20, active: true }, { id: "staff", label: "Staff 10%", type: "percent", value: 10, active: true }] },
    pin: null, ready: { menu: true, shift: true }, staffName: "Maria",
    shift: location.search.includes("noshift") ? null : { id: "s1", status: "open", openingCash: 200000, openedBy: "demo", openedByName: "Maria", openedAt: ts(now - 4 * 3600_000), dateKey: "20261123" },
    shiftOrders: [
      { id: "o1", orderNo: "20261123-A1B2-0012", status: "paid", total: 34000, subtotal: 34000, discount: null, discountAmount: 0, customerName: "Juan", items: [{ lineId: "a", productId: "it", name: "Iced Tea", categoryId: "drinks", unitPrice: 6000, qty: 4, modifiers: [], note: null, lineTotal: 24000 }, { lineId: "b", productId: "pad", name: "Paddle Rental", categoryId: "court", unitPrice: 10000, qty: 1, modifiers: [{ groupId: "brand", optionId: "j", name: "Joola", priceDelta: 0 }], note: null, lineTotal: 10000 }], payment: { method: "cash", amountDue: 34000, amountReceived: 50000, change: 16000, referenceNo: null, confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 3600_000) },
      { id: "o2", orderNo: "20261123-A1B2-0013", status: "paid", total: 28000, subtotal: 28000, discount: null, discountAmount: 0, customerName: null, items: [{ lineId: "c", productId: "wing", name: "Chicken Wings, 6 pcs", categoryId: "food", unitPrice: 28000, qty: 1, modifiers: [], note: null, lineTotal: 28000 }], payment: { method: "gcash_maya", amountDue: 28000, amountReceived: 28000, change: 0, referenceNo: "7012 334 1290", confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 1800_000) },
      { id: "o4", orderNo: "20261123-A1B2-0015", status: "charged", total: 28000, subtotal: 28000, discount: null, discountAmount: 0, amountPaid: 0, balanceDue: 28000, customerId: "c4", customerName: "Ana Lim", items: [{ lineId: "e", productId: "wing", name: "Chicken Wings, 6 pcs", categoryId: "food", unitPrice: 28000, qty: 1, modifiers: [], note: null, lineTotal: 28000 }], payment: { method: "charge", amountDue: 28000, amountReceived: 0, change: 0, referenceNo: null, confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 1200_000) },
      { id: "o5", orderNo: "20261123-A1B2-0016", status: "charged", total: 15000, subtotal: 15000, discount: null, discountAmount: 0, amountPaid: 0, balanceDue: 15000, customerId: "c2", customerName: "Maria Santos", openPlay: { key: "demo", label: "Evening 1" }, items: [{ lineId: "f", productId: "op", name: "Open Play", categoryId: "court", unitPrice: 15000, qty: 1, modifiers: [], note: null, lineTotal: 15000 }], payment: { method: "charge", amountDue: 15000, amountReceived: 0, change: 0, referenceNo: null, confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 900_000) },
      { id: "o3", orderNo: "20261123-A1B2-0014", status: "void", voidReason: "Wrong item", total: 9000, subtotal: 9000, discount: null, discountAmount: 0, customerName: null, items: [{ lineId: "d", productId: "rh", name: "Red Horse", categoryId: "beer", unitPrice: 9000, qty: 1, modifiers: [], note: null, lineTotal: 9000 }], payment: { method: "cash", amountDue: 9000, amountReceived: 9000, change: 0, referenceNo: null, confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 600_000) },
      { id: "o6", orderNo: "20261123-A1B2-0017", status: "paid", total: 50000, subtotal: 50000, discount: null, discountAmount: 0, customerName: null, items: [{ lineId: "g", productId: "cr", name: "Court Rental 1 hr", categoryId: "court", unitPrice: 50000, qty: 1, modifiers: [], note: null, lineTotal: 50000 }], payment: { method: "card", amountDue: 50000, amountReceived: 50000, change: 0, referenceNo: "4821", confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 500_000) },
      { id: "o7", orderNo: "20261123-A1B2-0018", status: "paid", total: 65000, subtotal: 65000, discount: null, discountAmount: 0, customerId: "c5", customerName: "Lito Ramos", items: [{ lineId: "h", productId: "tee", name: "PKL Dri-fit Tee", categoryId: "merch", unitPrice: 65000, qty: 1, modifiers: [], note: null, lineTotal: 65000 }], payment: { method: "card", amountDue: 65000, amountReceived: 65000, change: 0, referenceNo: "AP 77120", confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 400_000) },
      { id: "o8", orderNo: "20261123-A1B2-0019", status: "paid", total: 50000, subtotal: 50000, discount: null, discountAmount: 0, customerId: "c2", customerName: "Maria Santos", items: [{ lineId: "i", productId: "mplan_m", name: "Monthly membership", categoryId: "membership", unitPrice: 50000, qty: 1, modifiers: [], note: null, lineTotal: 50000, plan: { planId: "m" } }], payment: { method: "gcash_maya", amountDue: 50000, amountReceived: 50000, change: 0, referenceNo: "7012 998 1100", confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 300_000) },
      { id: "o9", orderNo: "20261123-A1B2-0020", status: "paid", total: 160000, subtotal: 160000, discount: null, discountAmount: 0, customerId: "c6", customerName: "Grace Tan", items: [{ lineId: "j", productId: "tourn", name: "Tournament entry", categoryId: "events", unitPrice: 80000, qty: 2, modifiers: [], note: null, lineTotal: 160000 }], payment: { method: "cash", amountDue: 160000, amountReceived: 160000, change: 0, referenceNo: null, confirmedBy: "demo" }, cashierName: "Maria", createdAt: ts(now - 200_000) },
    ] as never,
  });
  if (location.search.includes("full")) {
    useDevice.setState({ status: "full", limit: 2, devices: [
      { deviceId: "a1", deviceLabel: "iPad, Safari", userName: "Ana", startedAt: now - 3 * 3600_000 },
      { deviceId: "b2", deviceLabel: "Windows PC, Chrome", userName: "Ben", startedAt: now - 3600_000 },
    ] });
  } else useDevice.setState({ status: "skipped" });

  const dk = dateKey();
  const pl = (name: string, handle: string | null, x: Record<string, unknown> = {}) => ({ id: handle, handle, name, avatar: null, guest: !handle, ...x });
  const conf = [pl("Juan dela Cruz", "juandc"), pl("Mia S", "mias"), pl("Ben Reyes", "benr"), pl("Ana Lim", "analim"), pl("Carlo Tan", "carlot"), pl("Diane Uy", "dianeu"), pl("Eli Go", "elig"), pl("Faye Co", "fayec"), pl("Gab Sy", "gabsy"), pl("Hana Ong", "hanao"), pl("Ivan Lee", "ivanl"), pl("Jess +1", null)];
  const key = (h: string | null, n: string) => `${dk}_E1_${(h || n).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  const paid: Record<string, unknown> = {}, queue: Record<string, unknown> = {};
  conf.slice(0, 10).forEach((p, i) => {
    const k = key(p.handle, p.name);
    paid[k] = { key: k, name: p.name, handle: p.handle, session: "E1", label: "Evening 1", dateKey: dk, payMethod: i === 3 ? "charge" : i === 5 ? "voucher" : i % 2 ? "gcash_maya" : "cash", orderNo: `20261123-A1B2-00${20 + i}`, checkedIn: i !== 3 && i < 9, checkedInAt: ts(now - (60 - i * 4) * 60000), cid: ["c1", "c2", "c3", "c4"][i] ?? null };
    queue[k] = { status: i === 7 ? "rest" : "available", games: i % 3, waitSince: now - (30 - i * 3) * 60000, ...(i === 0 ? { lastGame: true } : {}) };
  });
  const lv = ["Novice", "Low Intermediate", "High Intermediate", "Advanced"];
  useLive.setState((st) => ({ customers: [...st.customers, ...conf.slice(4, 10).map((p, i) => ({ id: `x${i}`, name: p.name, reclubHandle: p.handle, level: lv[i % 4], balance: 0, creditLimit: 200000 }))] as never }));
  const k = (i: number) => key(conf[i]!.handle, conf[i]!.name);
  useOP.setState({
    demo: true, tenant: "pkl", loaded: true, cfg: { clubUrl: "https://reclub.co/clubs/@pkl", recordResults: true, limits: { E1: { cap: 24, day: dk, title: "Evening 1", hour: 16, start: "2026-11-23T16:00:00+08:00" } } }, sel: "E1",
    sessions: [{ code: "M1", day: dk, hour: 7, start: "2026-11-23T07:00:00+08:00", title: "Morning Open Play", time: "7:00 AM", url: "x" }, { code: "E1", day: dk, hour: 16, start: "2026-11-23T16:00:00+08:00", title: "Evening 1", time: "4:00 PM", url: "x" }, { code: "E2", day: dk, hour: 18, start: "2026-11-23T18:00:00+08:00", title: "Evening 2", time: "6:00 PM", url: "x" }],
    data: { E1: { fee: 15000, at: now, sections: { confirmed: { players: conf }, waitlisted: { players: [pl("Kim Ty", "kimt")] } }, hosts: [pl("Coach Rico", "rico")] } },
    paid: paid as never, queue: queue as never,
    active: { id: "act1", dateKey: dk, session: "E1", label: "Evening 1", status: "active", courts: { 1: { open: true }, 2: { open: true }, 3: { open: true }, 4: { open: true, closing: true } }, settings: {}, partnerCounts: {}, opponentCounts: {}, leader: { uid: "demo", name: "Maria", at: now + 9e9 } },
    matches: [
      { id: "m1", sessionId: "act1", status: "playing", court: 1, team1: [k(0), k(1)], team2: [k(2), k(4)], tier: 1, formedAt: 1, startedAt: now - 9 * 60000, mode: "timed", limit: 15 },
      { id: "m2", sessionId: "act1", status: "called", court: 2, team1: [k(5), k(6)], team2: [k(8), k(9)], tier: 1, formedAt: 2, calledAt: now - 30000 },
      // earlier games with a result, so Standings has rows
      { id: "d1", sessionId: "act1", status: "done", court: 1, team1: [k(0), k(5)], team2: [k(6), k(8)], tier: 1, formedAt: 0, startedAt: now - 70 * 60000, endedAt: now - 55 * 60000, won: [k(0), k(5)] },
      { id: "d2", sessionId: "act1", status: "done", court: 2, team1: [k(1), k(2)], team2: [k(4), k(6)], tier: 1, formedAt: 0, startedAt: now - 68 * 60000, endedAt: now - 52 * 60000, won: [k(4), k(6)] },
      { id: "d3", sessionId: "act1", status: "done", court: 1, team1: [k(0), k(6)], team2: [k(1), k(8)], tier: 1, formedAt: 0, startedAt: now - 50 * 60000, endedAt: now - 36 * 60000, won: [k(0), k(6)] },
      { id: "d4", sessionId: "act1", status: "done", court: 2, team1: [k(5), k(2)], team2: [k(4), k(9)], tier: 1, formedAt: 0, startedAt: now - 48 * 60000, endedAt: now - 33 * 60000, won: null },
      { id: "d5", sessionId: "act1", status: "done", court: 3, team1: [k(4), k(5)], team2: [k(2), k(8)], tier: 1, formedAt: 0, startedAt: now - 32 * 60000, endedAt: now - 18 * 60000, won: [k(4), k(5)] },
      { id: "m3", sessionId: "act1", status: "playing", court: 4, team1: [k(1), k(6)], team2: [k(0), k(2)], tier: 2, formedAt: 3, startedAt: now - 14 * 60000, mode: "timed", limit: 15 },
    ] as never,
    logs: [{ id: "l1", text: "Called to court 2: Diane U. / Eli G. vs Gab S. / Hana O.", byName: "Maria", createdAt: ts(now - 30000), sessionId: "act1" }],
  });

  const day0 = new Date(now - 2 * day).toLocaleDateString("en-CA"), day1 = new Date(now - day).toLocaleDateString("en-CA"), at1 = (h: number) => Date.parse(`${day1}T${String(h).padStart(2, "0")}:00:00+08:00`);
  useLedger.setState({ tenant: "pkl", loaded: true, accounts: [{ id: "drawer", name: "Cashier drawer", type: "drawer", sort: 0 }, { id: "gcash", name: "GCash", type: "gcash", details: "Ends 1234", sort: 1 }, { id: "bank", name: "Bank account", type: "bank", details: "Ends 5678", sort: 2 }, { id: "pc", name: "Petty cash", type: "petty", sort: 3 }] });
  Object.assign(ledgerDemo, { openings: { start: day0, balances: { drawer: { amount: 200000, date: day0 }, gcash: { amount: 1850000, date: day0 }, bank: { amount: 14500000, date: day0 }, pc: { amount: 300000, date: day0 } } },
    shifts: [{ id: "ls1", openedAt: at1(8), closedAt: at1(22), openingCash: 200000, countedCash: 1167000, openedByName: "Ana", varianceNote: "Short on change", totals: { cashSales: 972000, gcashMayaSales: 1580000 } }],
    payments: [{ id: "lp1", amount: 1425000, source: "bank", date: day1, status: "active", label: "Electricity, November", createdAt: at1(10), paidByName: "Maria" }, { id: "lp2", amount: 64000, source: "owner", accountId: "pc", date: day1, status: "active", label: "Cleaning supplies, to Ana", reimburseTo: "Ana", createdAt: at1(11), paidByName: "Maria" }],
    entries: [{ id: "le1", kind: "transfer", label: "Deposit", from: "drawer", to: "bank", amount: 900000, fee: 0, ref: null, note: null, date: day1, dateKey: day1.replaceAll("-", ""), status: "transit", drawer: true, shiftId: null, by: "x", byName: "Ana", createdAt: at1(23) }, { id: "le2", kind: "transfer", label: "Transfer", from: "gcash", to: "bank", amount: 2000000, fee: 1500, ref: "8831", note: null, date: day1, dateKey: day1.replaceAll("-", ""), status: "active", drawer: false, shiftId: null, by: "x", byName: "Maria", createdAt: at1(12) }] });

  // ?shot: a full, consistent evening for product screenshots
  if (location.search.includes("shot")) {
    const nm = ["Ana Reyes", "Ben Cruz", "Carla Medina", "Dan Lopez", "Ella Ramos", "Francis Tan", "Gia Mendoza", "Hans Villar", "Ivy Castro", "Joey Lim", "Kara Flores", "Leo Aquino", "Mika Torres", "Nico Bautista", "Olive Garcia", "Paolo Rivera", "Quinn Sy", "Rica Navarro", "Sam Uy", "Tess Dizon", "Vince Ong", "Wena Cortez", "Yani Perez", "Zia Lopez", "Alma Diaz", "Bong Roque", "Cita Luna", "Dom Abad", "Elsa Vega", "Fred Yu", "Grace Co", "Henry Ang"];
    const all = nm.map((n, i) => pl(n, `p${i}`)), kk = (i: number) => key(`p${i}`, ""), LV = ["Low Intermediate", "High Intermediate", "Low Intermediate", "Novice", "High Intermediate", "Low Intermediate"];
    const pd: Record<string, unknown> = {}, qd: Record<string, unknown> = {};
    all.slice(0, 31).forEach((p, i) => { const k = kk(i); pd[k] = { key: k, name: p.name, handle: p.handle, session: "E1", label: "Tuesday Open Play", dateKey: dk, payMethod: i === 30 ? "charge" : i % 3 ? "gcash_maya" : "cash", checkedIn: i < 29, checkedInAt: ts(now - (62 - i * 2) * 60000), cid: `s${i}` }; qd[k] = { status: i === 28 ? "rest" : "available", games: i < 12 ? 3 : 2, waitSince: now - (i < 16 ? 4 : 20 - i / 2) * 60000 }; });
    useLive.setState((st) => ({ customers: [...st.customers.map((c, i) => ({ ...c, reclubHandle: `x${i}x` })), ...all.map((p, i) => ({ id: `s${i}`, name: p.name, reclubHandle: p.handle, level: LV[i % 6], pref: "near", balance: 0, creditLimit: 200000, ...(i === 31 ? { memberId: "PM-00009", expiresOn: "2030-01-01", isMember: true } : {}) }))] as never }));
    const mt = (id: string, status: string, court: number | null, a: number, x: object = {}) => ({ id, sessionId: "act1", status, court, team1: [kk(a), kk(a + 1)], team2: [kk(a + 2), kk(a + 3)], tier: 1, formedAt: a, mode: "timed", limit: 15, ...x });
    useOP.setState((s) => ({ sessions: s.sessions.map((x) => (x.code === "E1" ? { ...x, title: "Tuesday Open Play" } : x)), data: { E1: { fee: 15000, at: now, sections: { confirmed: { players: all }, waitlisted: { players: [pl("Kim Ty", "kimt"), pl("Lara Sison", "laras")] } }, hosts: [pl("Coach Rico", "rico"), pl("Coach Mae", "mae")] } }, paid: pd as never, queue: qd as never,
      active: { ...s.active!, label: "Tuesday Open Play", courts: { 1: { open: true }, 2: { open: true }, 3: { open: true }, 4: { open: true } } },
      matches: [mt("a", "playing", 1, 0, { startedAt: now - 9 * 60000 }), mt("b", "playing", 2, 4, { startedAt: now - 13 * 60000 }), mt("c", "called", 3, 8, { calledAt: now - 30000 }), mt("d", "playing", 4, 12, { startedAt: now - 4 * 60000 }), mt("e", "ready", null, 16), mt("f", "ready", null, 20), mt("g", "ready", null, 24)] as never }));
  }

  if (!shot) seedOpenPlay();
  const D = new Date(now).toLocaleDateString("en-CA"), sl = (h: number, c: number, x: Record<string, unknown>) => ({ id: `${D}_${String(h).padStart(2, "0")}_c${c}`, date: D, hour: h, court: c, ...x });
  const rows = [
    sl(8, 1, { group: "g1", status: "paid", kind: "rental", product: "Court Rental 1 hr", customerName: "Juan dela Cruz", orderNo: "20261123-A1B2-0003" }), sl(9, 1, { group: "g1", status: "paid", kind: "rental", product: "Court Rental 1 hr", customerName: "Juan dela Cruz" }),
    sl(9, 3, { group: "g2", status: "charged", kind: "coaching", product: "Private Coaching", coachName: "Coach Ana", customerName: "Maria Santos" }),
    sl(10, 2, { group: "g3", status: "reserved", kind: "reserve", product: "Court reservation", customerName: "Barkada ni Ben" }), sl(11, 2, { group: "g3", status: "reserved", kind: "reserve", product: "Court reservation", customerName: "Barkada ni Ben" }),
    sl(7, 2, { group: "g7", status: "reserved", kind: "reserve", product: "Court reservation", customerName: "Rico Santos", noShow: { at: { seconds: Math.floor(now / 1000) - 3000, nanoseconds: 0 }, by: "demo", byName: "Maria" } }),
    sl(13, 4, { group: "g4", status: "pending", source: "online", customerName: "Lea Cruz", phone: "0917 222 3333", product: "Court Rental 1 hr" }),
    ...[2, 3].map((c) => sl(14, c, { group: `g5${c}`, status: "pending", source: "online", customerName: "Paolo Reyes", phone: "0917 444 5555", product: "Court Rental", price: 50000, payPref: "gcash", payRef: "9012345678901", payTotal: 100000, createdAt: { seconds: Math.floor(now / 1000) - 5400, nanoseconds: 0 } })),
    sl(16, 1, { group: "g6", status: "pending", source: "online", customerName: "Dan Uy", phone: "0917 666 7777", product: "Court Rental", price: 50000, payPref: "gcash", payRef: "9012345678901", payTotal: 50000, createdAt: { seconds: Math.floor(now / 1000) - 600, nanoseconds: 0 } }),
  ];
  const D1 = isoPlus(D, 1), D2 = isoPlus(D, 2), lost = (x: Partial<LostDoc> & Pick<LostDoc, "kind" | "date" | "hour">): LostDoc => ({ dateKey: x.date.replaceAll("-", ""), hours: 1, court: 1, customerId: null, customerName: null, source: "walk-in", reason: null, leadHours: 0, value: 50000, orderId: null, ...x });
  const lostDemo: LostDoc[] = [
    lost({ kind: "cancelled", date: D1, hour: 18, hours: 2, court: 3, customerName: "Carlo Tan", reason: "Customer cancelled", leadHours: 6.5, value: 100000 }),
    lost({ kind: "declined", date: D2, hour: 19, court: 1, customerName: "Jessa Villa", source: "online", leadHours: 30 }),
    lost({ kind: "turned_away", date: D, hour: 18, court: null, courts: 2, source: "phone", leadHours: 4, value: 100000 }),
  ];
  // one price change, kept in the offline cache like the other demo collections
  void disableNetwork(db);
  const pb = writeBatch(db); pb.set(doc(db, "companies", "pkl", "priceLog", "demo1"), { productId: "it", name: "Iced Tea", categoryId: "drinks", from: 5500, to: 6000, at: Timestamp.fromMillis(now - 12 * day), by: "demo", byName: "Maria" }); pb.commit().catch(() => {});
  useBK.setState({ demo: true, pubReady: true, lost: lostDemo, schedule: { open: 7, close: 22, blocks: [{ id: "op", label: "Open Play", days: [1, 3, 5], from: 16, to: 20, courts: [] }], once: [{ date: D1, from: 7, to: 12, label: "Rain", reason: "rain" }, { date: isoPlus(D, -5), from: 14, to: 18, label: "Rain", reason: "rain" }, { date: isoPlus(D, -12), from: 7, to: 13, courts: [3], label: "Resurfacing court 3", reason: "repair" }], skips: [] }, days: { [D]: Object.fromEntries(rows.map((r) => [r.id, r])) } as never, pending: rows.filter((r) => (r as { status?: string }).status === "pending").map((r) => [r]) as never });
}
