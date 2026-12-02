import assert from "node:assert/strict";
import { coachGuard } from "./coachGuard.ts";

const claims = { t: "pkl", r: "coach", lv: 1, m: {}, lim: { courts: 1 } } as never;
const u = { uid: "u" };
assert.equal(coachGuard({ loading: true, user: null, claims: null, coachId: undefined }, "pkl"), "loading");
assert.equal(coachGuard({ loading: false, user: null, claims: null, coachId: undefined }, "pkl"), "signed-out");
assert.equal(coachGuard({ loading: false, user: u, claims, coachId: "c1" }, "PKL"), "ready");
assert.equal(coachGuard({ loading: false, user: u, claims, coachId: "c1" }, "other"), "wrong-venue");
assert.equal(coachGuard({ loading: false, user: u, claims, coachId: null }, "pkl"), "not-coach");
console.log("coachGuard ok");
