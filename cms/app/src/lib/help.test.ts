import { describe, expect, it } from "vitest";
import { helpUrl } from "./help";

describe("helpUrl", () => {
  it("returns the manual page for a known tab", () => {
    expect(helpUrl("pos")).toBe("https://picklemanage.app/cms/manual/sales-record/");
  });
  it("returns null for a tab with no page", () => {
    expect(helpUrl("nope" as never)).toBeNull();
  });
  it("returns null for undefined", () => {
    expect(helpUrl(undefined)).toBeNull();
  });
});
