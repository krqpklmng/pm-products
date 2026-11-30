import { describe, expect, it } from "vitest";
import { decodeDoc, encodeFields } from "../src/google/firestore";

describe("Firestore REST value encoding", () => {
  it("round-trips nested data", () => {
    const data = { name: "PKL", n: 3, ratio: 1.5, ok: true, none: null, tags: ["a", "b"], lim: { courts: 4, staff: 5 }, big: 1801324800000 };
    expect(decodeDoc({ fields: encodeFields(data) })).toEqual(data);
  });
  it("integers stay integers, floats stay floats", () => {
    const f = encodeFields({ a: 2, b: 2.5 });
    expect(f.a).toEqual({ integerValue: "2" });
    expect(f.b).toEqual({ doubleValue: 2.5 });
  });
});
