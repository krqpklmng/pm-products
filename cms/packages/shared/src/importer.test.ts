import { describe, expect, it } from "vitest";
import { normHeader, parseDate, parseMoney, phoneKey, planImport, readRows, SHEETS, type ImportCurrent, type Row, type SheetName } from "./importer";

const empty = (): ImportCurrent => ({ products: [], categories: [], groups: [], consign: {}, consignors: [], coaches: [], customers: [], on: { consignment: true, coaches: true, membership: true } });
/** rows from objects keyed by template header (with * and (₱)) */
const R = (sheet: SheetName, ...objs: Record<string, string | number | null>[]): Row[] =>
  readRows(SHEETS[sheet], objs.map((o, i) => ({ row: i + 2, cells: SHEETS[sheet].map((h) => o[h.replace("*", "")] ?? o[h] ?? null) })));
const T = "2026-12-05";

describe("importer parsing", () => {
  it("headers, money, dates, phones", () => {
    expect(normHeader(" Price (₱)* ")).toBe("price");
    expect(parseMoney("₱1,500.50")).toBe(150050);
    expect(parseMoney(60)).toBe(6000);
    expect(parseMoney("")).toBeNull();
    expect(parseMoney("abc")).toBeNaN();
    expect(parseMoney(-5)).toBeNaN();
    expect(parseDate("2027-01-31")).toBe("2027-01-31");
    expect(parseDate("1/31/2027")).toBe("2027-01-31");
    expect(parseDate(new Date(Date.UTC(2027, 0, 31)))).toBe("2027-01-31");
    expect(parseDate("31 Jan")).toBe("bad");
    expect(phoneKey("+63 917 555 0101")).toBe(phoneKey("0917-555-0101"));
  });

  it("skips the example row and empty rows", () => {
    const rows = R("Items", { "Category": "Drinks", "Item name": "Example: Iced Tea (delete this row)", "Price (₱)": 60 }, {}, { "Category": "Drinks", "Item name": "Water", "Price (₱)": 25 });
    expect(rows.map((r) => r.row)).toEqual([4]);
  });
});

describe("planImport", () => {
  it("new items with a new category, sizes and stock", () => {
    const p = planImport({ Items: R("Items",
      { "Category": "Merch", "Item name": "Shirt", "Size": "M", "Price (₱)": 600, "Stock on hand": 5 },
      { "Category": "Merch", "Item name": "Shirt", "Size": "L", "Price (₱)": 600 },
      { "Category": "Drinks", "Item name": "Water", "Price (₱)": "" }) }, empty(), T);
    expect(p.Items.new.map((o) => [o.data.name, o.data.variant?.label, o.data.trackStock, o.stock?.to])).toEqual([["Shirt – M", "M", true, 5], ["Shirt – L", "L", false, undefined]]);
    expect(p.Items.errors).toEqual([{ row: 4, name: "Water", reason: "Price is empty." }]);
    expect(p.newCategories).toEqual(["Merch"]);
  });

  it("the same item twice is an error on the second row", () => {
    const p = planImport({ Items: R("Items", { "Category": "Drinks", "Item name": "Water", "Price (₱)": 25 }, { "Category": "Drinks", "Item name": " water ", "Price (₱)": 30 }) }, empty(), T);
    expect(p.Items.new).toHaveLength(1);
    expect(p.Items.errors[0]).toMatchObject({ row: 3, reason: "Same item as row 2. This row is skipped." });
  });

  it("re-uploading unchanged data writes nothing", () => {
    const cur = empty();
    cur.categories = [{ id: "c1", name: "Drinks" }];
    cur.products = [{ id: "p1", name: "Water", categoryId: "c1", price: 2500, trackStock: true, stockQty: 48, lowStockThreshold: 10, favorite: false, available: true, modifierGroupIds: [] }];
    const p = planImport({ Items: R("Items", { "Category": "Drinks", "Item name": "Water", "Price (₱)": 25, "Track stock": "Yes", "Stock on hand": 48, "Warn at": 10, "Favorite": "No", "Available": "Yes" }) }, cur, T);
    expect(p.Items.same).toHaveLength(1);
    expect(p.Items.update).toHaveLength(0);
    expect(p.writes).toBe(0);
  });

  it("update: price and stock change; consigned stock is not touched", () => {
    const cur = empty();
    cur.categories = [{ id: "c1", name: "Paddles" }];
    cur.products = [
      { id: "p1", name: "Joola", categoryId: "c1", price: 420000, trackStock: true, stockQty: 2 },
      { id: "p2", name: "Selkirk", categoryId: "c1", price: 650000, trackStock: true, stockQty: 1 },
    ];
    cur.consign = { p2: { consignorId: "mr", consignorName: "Marco", cost: 480000, active: true } };
    const p = planImport({ Items: R("Items", { "Category": "Paddles", "Item name": "Joola", "Price (₱)": 4500, "Stock on hand": 3 }, { "Category": "Paddles", "Item name": "Selkirk", "Price (₱)": 6500, "Stock on hand": 9 }) }, cur, T);
    expect(p.Items.update[0]).toMatchObject({ id: "p1", diff: ["price"], stock: { from: 2, to: 3 } });
    expect(p.Items.same.map((s) => s.row)).toEqual([3]);
    expect(p.Items.notes[0]?.reason).toMatch(/Consignment/);
  });

  it("options group rows into one group; items must name a known group", () => {
    const p = planImport({
      Options: R("Options", { "Option group": "Sugar level", "Choice": "Less", "Pick": "One" }, { "Option group": "sugar level", "Choice": "None", "Extra price (₱)": 0 }),
      Items: R("Items", { "Category": "Drinks", "Item name": "Tea", "Price (₱)": 60, "Options": "Sugar level" }, { "Category": "Drinks", "Item name": "Coffee", "Price (₱)": 95, "Options": "Sugar" }),
    }, empty(), T);
    expect(p.Options.new).toHaveLength(1);
    expect(p.Options.new[0]!.options.map((o) => o.name)).toEqual(["Less", "None"]);
    expect(p.Items.new.map((o) => o.data.groupNames)).toEqual([["Sugar level"]]);
    expect(p.Items.errors[0]?.reason).toMatch(/"Sugar" isn't in the Options sheet/);
  });

  it("consignment can use an item from the same file", () => {
    const p = planImport({
      Items: R("Items", { "Category": "Merch", "Item name": "Shirt", "Size": "M", "Price (₱)": 600, "Stock on hand": 5 }),
      Consignment: R("Consignment", { "Consignor": "Dink Apparel", "Item name": "Shirt", "Size": "M", "Consignor price (₱)": 400 }, { "Consignor": "Dink Apparel", "Item name": "Hat", "Consignor price (₱)": 100 }),
    }, empty(), T);
    expect(p.Consignment.new).toHaveLength(1);
    expect(p.Consignment.new[0]).toMatchObject({ productKey: "shirt – m", productId: null, consignorId: null, cost: 40000 });
    expect(p.Consignment.errors[0]?.reason).toMatch(/isn't in the Items sheet or the menu/);
  });

  it("consigned by someone else is an error; same consignor updates the price", () => {
    const cur = empty();
    cur.products = [{ id: "p1", name: "Joola", categoryId: "c", price: 1 }, { id: "p2", name: "Asics", categoryId: "c", price: 1 }];
    cur.consign = { p1: { consignorId: "mr", consignorName: "Marco", cost: 300000, active: true }, p2: { consignorId: "ck", consignorName: "Court Kicks", cost: 1, active: true } };
    cur.consignors = [{ id: "mr", name: "Marco", contact: null, note: null, active: true }];
    const p = planImport({ Consignment: R("Consignment", { "Consignor": "marco", "Item name": "Joola", "Consignor price (₱)": 3200 }, { "Consignor": "Marco", "Item name": "Asics", "Consignor price (₱)": 1 }) }, cur, T);
    expect(p.Consignment.update[0]).toMatchObject({ mode: "cost", productId: "p1", consignorId: "mr", cost: 320000 });
    expect(p.Consignment.errors[0]?.reason).toBe("Already consigned by Court Kicks. Change it in Consignment.");
  });

  it("accounts: same name needs a mobile; owes only on new accounts; members", () => {
    const cur = empty();
    cur.products = [{ id: "plan1", name: "Monthly membership", categoryId: "m", price: 50000, membershipPlanId: "mp1", memLenN: 1, memLenU: "months" }];
    cur.customers = [{ id: "a", name: "Ana Cruz" }, { id: "b", name: "Ana Cruz" }, { id: "c", name: "Ben", phone: "0917 555 0101", balance: 1000 }];
    const p = planImport({ Accounts: R("Accounts",
      { "Name": "Ana Cruz" },
      { "Name": "Ben Reyes", "Mobile": "09175550101", "Owes (₱)": 200 },
      { "Name": "Carla", "Owes (₱)": 150, "Credit (₱)": 50, "Member plan": "monthly membership", "Member until": "2027-03-01" },
      { "Name": "Dan", "Member plan": "Yearly" }) }, cur, T);
    expect(p.Accounts.errors.map((e) => e.row)).toEqual([2, 5]);
    expect(p.Accounts.errors[0]!.reason).toMatch(/2 accounts are named Ana Cruz/);
    expect(p.Accounts.update[0]).toMatchObject({ id: "c", diff: ["name"] });
    expect(p.Accounts.notes[0]?.reason).toMatch(/only set on new accounts/);
    expect(p.Accounts.new[0]).toMatchObject({ owes: 15000, credit: 5000, member: { planId: "mp1", planName: "Monthly membership", n: 1, u: "months", until: "2027-03-01" } });
  });

  it("sheets for a module that's off are skipped", () => {
    const cur = empty(); cur.on.coaches = false;
    const p = planImport({ Coaches: R("Coaches", { "Coach name": "Ken" }) }, cur, T);
    expect(p.Coaches.new).toHaveLength(0);
    expect(p.skipped).toEqual([{ sheet: "Coaches", reason: "Coaches isn't in your plan." }]);
  });
});

describe("planImport members", () => {
  it("an existing member with a later expiry is unchanged even if the plan was renamed", () => {
    const cur = empty();
    cur.customers = [{ id: "t", name: "Toni", memberId: "PM-00001", planName: "Annual membership", expiresOn: "2027-06-01" }];
    const p = planImport({ Accounts: R("Accounts", { "Name": "Toni", "Member plan": "Annual membership", "Member until": "2027-06-01" }) }, cur, T);
    expect(p.Accounts.errors).toEqual([]);
    expect(p.Accounts.same).toHaveLength(1);
  });
});
