import { describe, expect, it } from "vitest";
import { isMobile, matchCustomer, normPhone } from "./customerMatch";

const L = [
  { id: "a", name: "Cruz, Ana Marie", phone: "+639171234567" },
  { id: "b", name: "Ben Uy", phone: "09181112222", active: false },
  ...Array.from({ length: 8 }, (_, i) => ({ id: `s${i}`, name: `Sam Santos ${i}`, phone: null })),
];

describe("customer match", () => {
  it("phone formats normalize the same way", () => {
    expect(normPhone("+63 917-123 4567")).toBe("9171234567");
    expect(normPhone("0917 123 4567")).toBe("9171234567");
    expect(normPhone("9171234567")).toBe("9171234567");
  });
  it("finds the account by phone in another format", () => expect(matchCustomer("0917 123 4567", L).exact).toBe("a"));
  it("an inactive account is never exact", () => expect(matchCustomer("0918 111 2222", L).exact).toBeNull());
  it("matches every word of the name, in any order", () => expect(matchCustomer("ana cruz", L).options).toEqual(["a"]));
  it("at most 6 options", () => expect(matchCustomer("sam", L).options).toHaveLength(6));
  it("a mobile number missing a digit is not a full mobile", () => {
    expect(isMobile("0917 123 456")).toBe(false);
    expect(isMobile("0917 123 4567")).toBe(true);
    expect(isMobile("+63 917 123 4567")).toBe(true);
    expect(matchCustomer("0917 123 456", [{ id: "z", name: "Z", phone: "0917123456" }]).exact).toBeNull();
  });
  it("blank finds nothing", () => expect(matchCustomer("  ", L)).toEqual({ exact: null, options: [] }));
});
