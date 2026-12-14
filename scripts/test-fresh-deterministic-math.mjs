import assert from "node:assert/strict";
import { resolveFreshDeterministicMath } from "../src/core/fresh-ai/FreshDeterministicMath.ts";

const cases = [
  ["1+2", "3"],
  ["2+4=", "6"],
  ["2 + 4 =", "6"],
  ["2 + 3 * 4", "14"],
  ["(2 + 3) * 4", "20"],
  ["0.1 + 0.2", "0.3"],
  ["1 / 3", "1/3"],
  ["2 ^ 10", "1024"],
  ["-2 ^ 2", "-4"],
  ["(3/4) + (1/4)", "1"],
  ["10 % 3", "1"],
];
for (const [expression, expected] of cases) {
  const result = resolveFreshDeterministicMath(expression);
  assert.equal(result?.kind, "computed", expression);
  if (result?.kind === "computed") assert.equal(result.exact, expected, expression);
}
const percentageDivision = resolveFreshDeterministicMath("10% ÷ 3");
assert.equal(percentageDivision?.kind, "computed");
if (percentageDivision?.kind === "computed") {
  assert.equal(percentageDivision.exact, "1/30");
  assert.equal(percentageDivision.approximate, undefined);
}

const radical = resolveFreshDeterministicMath("10 √ 2");
assert.equal(radical?.kind, "computed");
if (radical?.kind === "computed") {
  assert.equal(radical.exact, "14.14213562373");
  assert.equal(radical.approximate, true);
}

assert.equal(resolveFreshDeterministicMath("How many mangoes are there?"), null);
assert.equal(resolveFreshDeterministicMath("I have 2 apples and 3 oranges"), null);
assert.match(resolveFreshDeterministicMath("1 / 0")?.kind === "error" ? resolveFreshDeterministicMath("1 / 0").error : "", /zero/i);
assert.match(resolveFreshDeterministicMath("2 +")?.kind === "error" ? resolveFreshDeterministicMath("2 +").error : "", /unexpected|expected/i);
assert.match(resolveFreshDeterministicMath("2 ** 3")?.kind === "error" ? resolveFreshDeterministicMath("2 ** 3").error : "", /expected|extra/i);
console.log("Fresh deterministic math kernel: all checks passed.");
