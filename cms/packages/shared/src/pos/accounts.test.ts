import { describe, expect, it } from "vitest";
import { allocateSettlement, creditCheck, searchAccounts, settleError } from "./accounts";

describe("credit limit check", () => {
  it("computes new balance, overage and percent used", () => {
    expect(creditCheck(150000, 200000, 30000)).toEqual({ after: 180000, over: 0, pct: 90 });
    expect(creditCheck(190000, 200000, 30000)).toEqual({ after: 220000, over: 20000, pct: 100 });
    expect(creditCheck(0, 0, 500)).toEqual({ after: 500, over: 500, pct: 0 });
  });
});

describe("settlements (oldest charged orders first, like V1)", () => {
  const orders = [{ id: "b", balanceDue: 5000, t: 2 }, { id: "a", balanceDue: 3000, t: 1 }, { id: "c", balanceDue: 4000, t: 3 }];
  it("pays oldest first and splits the last one", () => {
    expect(allocateSettlement(orders, 9000)).toEqual([
      { orderId: "a", amount: 3000, full: true, balanceDue: 3000 },
      { orderId: "b", amount: 5000, full: true, balanceDue: 5000 },
      { orderId: "c", amount: 1000, full: false, balanceDue: 4000 },
    ]);
  });
  it("validates amount against balance", () => {
    expect(settleError(0, 1000)).toMatch(/amount/i);
    expect(settleError(1500, 1000)).toMatch(/exceed/i);
    expect(settleError(1000, 1000)).toBeNull();
  });
});

describe("account search", () => {
  const cs = [
    { id: "1", name: "Juan dela Cruz", nickname: "JD", reclubHandle: "juandc", phone: "0917 555 0101" },
    { id: "2", name: "Maria Santos", reclubName: "Mia S", phone: "0918 222 3333" },
    { id: "3", name: "Juana Reyes" },
  ];
  it("matches name, nickname, Reclub and phone digits; starts-with ranks first", () => {
    expect(searchAccounts(cs, "jua").map((c) => c.id)).toEqual(["1", "3"]);
    expect(searchAccounts(cs, "mia").map((c) => c.id)).toEqual(["2"]);
    expect(searchAccounts(cs, "@juandc").map((c) => c.id)).toEqual(["1"]);
    expect(searchAccounts(cs, "5550101").map((c) => c.id)).toEqual(["1"]);
    expect(searchAccounts(cs, "reyes").map((c) => c.id)).toEqual(["3"]);
    expect(searchAccounts(cs, " ")).toEqual([]);
  });
});
