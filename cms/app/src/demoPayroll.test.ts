import { describe, expect, it } from "vitest";
import { PAY_DEFAULTS, personPay } from "@pm/shared";
import { DEMO_PAY_SETTINGS, demoEntries, demoRates } from "./demoPayroll";

describe("demo payroll", () => {
  it("Ana's period pays 8,874.33 as in the mockup", () => {
    const s = { ...PAY_DEFAULTS, ...DEMO_PAY_SETTINGS };
    const mine = demoEntries().map((e, i) => ({ ...e, id: `e${i}` })).filter((e) => e.personId === "u-ana");
    expect(personPay(mine, demoRates().find((r) => r.personId === "u-ana")!, s).gross).toBe(887433);
  });
});
