import assert from "node:assert/strict";
import fs from "node:fs";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const insights = read("../src/features/fresh-flow/components/ShortsYourShortInsights.tsx");
const sheet = read("../src/features/fresh-flow/components/ShortsYourShortSheet.tsx");
const sql = read("../supabase/migrations/20261103150000_fresh_short_audience_lens.sql");
const pkg = read("../package.json");
const workflow = read("../.github/workflows/fresh-shorts-gate.yml");

assert.match(insights, /rpc\("fresh_short_audience_lens", \{ p_short_id: shortId \}\)/, "insights read the owner-only aggregate function");
assert.match(insights, /parseLens\(data\)/, "uses the shared privacy-safe parser");
assert.match(insights, /Retention appears once \$\{lens\.minViewers\} people have watched|Retention appears once \{lens\.minViewers\} people have watched/, "small audiences are withheld, not estimated");
assert.match(insights, /rather than an estimate/, "unavailable state never invents numbers");
assert.doesNotMatch(insights, /viewer_id|actor_id|session_id/, "never touches individual viewers");
assert.match(sheet, /<ShortsYourShortInsights shortId=\{shortId\} viewCount=\{viewCount\} \/>/, "Your Short shows the insights");
assert.match(sql, /v_owner <> v_uid/, "only the creator can read their Short's totals");
assert.match(sql, /v_viewers < 5/, "totals are withheld under 5 viewers");
assert.match(pkg, /"test:fresh-shorts-your-short-insights"/);
assert.match(workflow, /npm run test:fresh-shorts-your-short-insights/);
console.log("Your Short insights contract ok");
