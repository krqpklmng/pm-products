import { describe, expect, it } from "vitest";
import { normalizeVenue, toStaffEmail } from "./staffEmail";

describe("staff email", () => {
  it("normalizes venue code and username", () => {
    expect(toStaffEmail(" PKL ", "Juan")).toBe("juan@pkl.pos");
    expect(normalizeVenue("  Pkl-Box ")).toBe("pkl-box");
  });
  it("rejects empty or invalid parts", () => {
    expect(() => toStaffEmail("", "juan")).toThrow(/venue code/i);
    expect(() => toStaffEmail("pkl", "  ")).toThrow(/username/i);
    expect(() => toStaffEmail("pk l", "juan")).toThrow(/venue code/i);
  });
});

import { tenantFromEmail } from "./staffEmail";
describe("tenantFromEmail", () => {
  it("reads the venue from a staff email", () => {
    expect(tenantFromEmail("juan@pkl.pos")).toBe("pkl");
    expect(tenantFromEmail("owner@gmail.com")).toBeNull();
    expect(tenantFromEmail(null)).toBeNull();
  });
});
