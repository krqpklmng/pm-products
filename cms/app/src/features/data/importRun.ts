/** Runs an import plan: Options → categories → Items → Consignment → Coaches → Accounts, in batches of at most 450 writes. */
import { doc, increment, serverTimestamp, writeBatch, type WriteBatch } from "firebase/firestore";
import { dateKey, memIdOf, todayISO, type ImportPlan, type SheetName } from "@pm/shared";
import { auth, db } from "@/firebase/init";
import { col, ref, useLive } from "@/data/live";
import { audit } from "@/data/writes";
import { consignOps } from "@/data/consignWrites";
import { createCoach } from "@/data/coaches";
import { ApiError } from "@/lib/api";

const MAX = 450;
// demo runs with the network off: writes land in the offline cache and never get a server reply
const DEMO = import.meta.env.MODE === "demo";
const kw = (name: string) => name.toLowerCase().split(/\s+/).filter((w) => w && w !== "–");
const low = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Commits whenever the next group of writes wouldn't fit, so related writes stay together. */
class Batcher {
  private b: WriteBatch = writeBatch(db); private n = 0;
  async need(k: number): Promise<WriteBatch> { if (this.n + k > MAX) await this.flush(); this.n += k; return this.b; }
  async flush() { if (!this.n) return; const b = this.b; this.b = writeBatch(db); this.n = 0; if (DEMO) void b.commit(); else await b.commit(); }
}

export interface RunResult { done: Partial<Record<SheetName, number>>; skipped: Partial<Record<SheetName, { row: number; reason: string }[]>>; error: string | null }

export async function runImport(plan: ImportPlan, opts: { sendInvites: boolean }, step: (s: string) => void): Promise<RunResult> {
  const T = useLive.getState().tenant!, me = auth.currentUser?.uid ?? "demo", staff = useLive.getState().staffName || null;
  const res: RunResult = { done: {}, skipped: {}, error: null }, B = new Batcher();
  let at = "Options";
  const log = async (sheet: SheetName, n: number, u: number) => { if (n + u) audit(await B.need(1), `import: ${sheet}, ${n} new, ${u} updated`, null, "settings", "data", "import"); };
  try {
    // Options
    step("Options…");
    const groupId = new Map(useLive.getState().groups.map((g) => [low(g.name), g.id]));
    for (const o of [...plan.Options.new, ...plan.Options.update]) {
      const r = o.id ? ref(T, "modifierGroups", o.id) : doc(col(T, "modifierGroups"));
      const options = o.options.map((x) => ({ id: x.id ?? crypto.randomUUID().slice(0, 6), name: x.name, priceDelta: x.priceDelta, default: false }));
      (await B.need(1)).set(r, { name: o.name, selection: o.selection, required: o.required, minSelect: o.required ? 1 : 0, maxSelect: o.selection === "single" ? 1 : options.length, options, active: true, updatedAt: serverTimestamp(), ...(o.id ? {} : { createdAt: serverTimestamp() }) }, { merge: true });
      groupId.set(low(o.name), r.id);
    }
    await log("Options", plan.Options.new.length, plan.Options.update.length);
    await B.flush(); res.done.Options = plan.Options.new.length + plan.Options.update.length;

    // Categories + Items
    at = "Items"; step("Items…");
    const catId = new Map(useLive.getState().categories.map((c) => [low(c.name), c.id]));
    for (const name of plan.newCategories) {
      const r = doc(col(T, "categories"));
      (await B.need(1)).set(r, { name, sortOrder: 0, active: true, icon: name, stream: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      catId.set(low(name), r.id);
    }
    const itemId = new Map<string, string>(), stockAfter = new Map<string, number>();
    for (const o of [...plan.Items.new, ...plan.Items.update]) {
      const d = o.data, r = o.id ? ref(T, "products", o.id) : doc(col(T, "products"));
      const full = {
        name: d.name, categoryId: o.categoryId ?? catId.get(low(d.categoryName))!, price: d.price, memberPrice: d.memberPrice, trackStock: d.trackStock, lowStockThreshold: d.lowStockThreshold,
        modifierGroupIds: d.groupNames.map((g) => groupId.get(low(g))!).filter(Boolean), favorite: d.favorite, available: d.available, variant: d.variant, searchKeywords: kw(d.name),
      };
      const b = await B.need(o.stock ? 2 : 1);
      if (!o.id) b.set(r, { ...full, active: true, type: null, components: null, needsCoach: null, coachFee: null, sortOrder: null, stockQty: d.trackStock ? o.stock?.to ?? 0 : null, sold: false, imageUrl: "", createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      else {
        const pick: Record<string, unknown> = { updatedAt: serverTimestamp() };
        for (const k of o.diff) {
          if (k === "categoryName") pick.categoryId = full.categoryId; else if (k === "groupNames") pick.modifierGroupIds = full.modifierGroupIds;
          else if (k === "name") { pick.name = full.name; pick.searchKeywords = full.searchKeywords; } else pick[k] = full[k];
        }
        if (o.stock) pick.stockQty = increment(o.stock.to - o.stock.from);
        b.update(r, pick);
      }
      if (o.stock) b.set(doc(col(T, "stockMovements")), { productId: r.id, type: "correction", qtyChange: o.stock.to - o.stock.from, qtyAfter: o.stock.to, reason: "Imported", orderId: null, staffId: me, createdAt: serverTimestamp(), dateKey: dateKey() });
      itemId.set(o.key, r.id);
      if (d.trackStock) stockAfter.set(o.key, o.stock?.to ?? (o.id ? useLive.getState().products.find((p) => p.id === o.id)?.stockQty ?? 0 : 0));
    }
    await log("Items", plan.Items.new.length, plan.Items.update.length);
    await B.flush(); res.done.Items = plan.Items.new.length + plan.Items.update.length;

    // Consignment
    at = "Consignment"; step("Consignment…");
    const cons = new Map(useLive.getState().consignors.map((c) => [low(c.name), { id: c.id, name: c.name, contact: c.contact }]));
    for (const o of [...plan.Consignment.new, ...plan.Consignment.update]) {
      let c = cons.get(low(o.consignorName));
      if (!c) {
        const r = doc(col(T, "consignors"));
        (await B.need(1)).set(r, { name: o.consignorName, contact: o.contact, note: null, active: true, createdBy: me, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        c = { id: r.id, name: o.consignorName, contact: o.contact }; cons.set(low(o.consignorName), c);
      } else if (o.contact && o.contact !== c.contact) {
        (await B.need(1)).update(ref(T, "consignors", c.id), { contact: o.contact, updatedAt: serverTimestamp() }); c.contact = o.contact;
      }
      if (o.mode === "cost") { (await B.need(1)).update(ref(T, "consignItems", o.productId!), { cost: o.cost, updatedAt: serverTimestamp() }); continue; }
      const id = o.productId ?? itemId.get(o.productKey)!, p = useLive.getState().products.find((x) => x.id === id);
      const qty = stockAfter.get(o.productKey) ?? p?.stockQty ?? 0;
      consignOps(await B.need(3), { id, name: o.productName, trackStock: p?.trackStock ?? stockAfter.has(o.productKey) }, c, o.cost, qty);
    }
    await log("Consignment", plan.Consignment.new.length, plan.Consignment.update.length);
    await B.flush(); res.done.Consignment = plan.Consignment.new.length + plan.Consignment.update.length;

    // Coaches: one Worker call each (coach limit)
    at = "Coaches";
    let coaches = 0;
    for (const o of plan.Coaches.new) {
      step(`Coaches… ${coaches + 1} of ${plan.Coaches.new.length}`);
      try { await createCoach({ name: o.name, intro: o.intro, email: opts.sendInvites ? o.email ?? "" : "", color: "#15803d" }); coaches++; }
      catch (e) {
        const lim = e instanceof ApiError && e.code === "coach_limit";
        const reason = lim ? `Coach limit reached (${(e.data as { limit?: number } | null)?.limit ?? "?"}). Ask us to raise it.` : `Not added: ${(e as Error).message}`;
        (res.skipped.Coaches ??= []).push({ row: o.row, reason });
        if (lim) plan.Coaches.new.slice(plan.Coaches.new.indexOf(o) + 1).forEach((x) => res.skipped.Coaches!.push({ row: x.row, reason }));
        if (lim) break;
      }
    }
    await log("Coaches", coaches, 0);
    res.done.Coaches = coaches;

    // Accounts
    at = "Accounts"; step("Accounts…");
    const st = useLive.getState(), lim = (st.settings.defaultCreditLimit as number | undefined) ?? 200000;
    let lastNo = Math.max(st.memberLast, ...st.customers.map((c) => c.memberNo ?? 0));
    const today = todayISO(), dk = today.replaceAll("-", "");
    for (const o of [...plan.Accounts.new, ...plan.Accounts.update]) {
      const ex = o.id ? st.customers.find((c) => c.id === o.id) : undefined, r = o.id ? ref(T, "customers", o.id) : doc(col(T, "customers"));
      const b = await B.need(o.member ? 4 : 1);
      let mem: Record<string, unknown> = {};
      if (o.member) {
        const newNo = !ex?.memberId, no = ex?.memberNo ?? ++lastNo, memberId = ex?.memberId ?? memIdOf(st.settings, no);
        if (newNo) b.set(ref(T, "counters", "members"), { last: no }, { merge: true });
        b.set(doc(col(T, "memberships")), { customerId: r.id, customerName: o.data.name, memberId, planId: o.member.planId, planName: o.member.planName, lengthN: o.member.n, lengthUnit: o.member.u, price: 0,
          start: today, end: o.member.until, orderId: null, orderNo: null, method: "import", renewal: !newNo, by: me, byName: staff, status: "active", dateKey: dk, soldKey: dk, createdAt: serverTimestamp() });
        mem = { isMember: true, memberId, memberNo: no, planId: o.member.planId, planName: o.member.planName, expiresOn: o.member.until, memberStart: ex?.memberStart || today };
      }
      if (!o.id) b.set(r, { ...o.data, duprId: null, pref: "near", source: null, balance: o.owes, credit: o.credit, creditLimit: lim, active: true, ...mem, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      else b.update(r, { ...Object.fromEntries(o.diff.map((k) => [k, o.data[k]])), ...mem, updatedAt: serverTimestamp() });
    }
    if (lastNo > st.memberLast) useLive.setState({ memberLast: lastNo });
    await log("Accounts", plan.Accounts.new.length, plan.Accounts.update.length);
    await B.flush(); res.done.Accounts = plan.Accounts.new.length + plan.Accounts.update.length;
  } catch (e) {
    res.error = `Stopped at ${at}: ${(e as Error).message}. What's listed as imported is saved. Upload the same file again to finish the rest.`;
  }
  return res;
}
