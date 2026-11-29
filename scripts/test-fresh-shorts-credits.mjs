import assert from "node:assert/strict";
import fs from "node:fs";
import { buildCreditChain, creditLabel, toCreditNode } from "../src/features/fresh-flow/core/shortsCredits.ts";

const rows = {
  a: { id: "a", author_id: "u1", caption: "orig", remix_of_short_id: null, duet_of_short_id: null },
  b: { id: "b", author_id: "u2", caption: "remix", remix_of_short_id: "a", duet_of_short_id: null },
  c: { id: "c", author_id: "u3", caption: "duet", remix_of_short_id: null, duet_of_short_id: "b" },
  x: { id: "x", author_id: "u4", caption: null, remix_of_short_id: "y", duet_of_short_id: null },
  y: { id: "y", author_id: "u5", caption: "", remix_of_short_id: "x", duet_of_short_id: null },
  g: { id: "g", author_id: "u6", caption: "gone parent", remix_of_short_id: "missing", duet_of_short_id: null },
};
const fetchOne = async (id) => (rows[id] ? toCreditNode(rows[id]) : null);

let r = await buildCreditChain("c", fetchOne);
assert.deepEqual(r.chain.map((n) => n.id), ["a", "b", "c"], "original first, start last");
assert.deepEqual(r.chain.map((n) => n.kind), ["original", "remix", "duet"]);
assert.equal(r.broken, false);
r = await buildCreditChain("a", fetchOne);
assert.equal(r.chain.length, 1);
r = await buildCreditChain("x", fetchOne);
assert.equal(r.chain.length, 2, "a cycle stops instead of looping");
r = await buildCreditChain("g", fetchOne);
assert.equal(r.broken, true, "a removed parent is reported");
r = await buildCreditChain("c", fetchOne, 2);
assert.equal(r.truncated, true);
assert.equal(creditLabel("duet"), "Duet with");

const ui = fs.readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
assert.match(ui, /ShortsCreditTrailSheet/);
console.log("Shorts credit trail tests passed.");
