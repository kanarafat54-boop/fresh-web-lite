import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync(new URL("../supabase/migrations/20261129150000_fresh_push_comment_reactions.sql", import.meta.url), "utf8");
const pkg = fs.readFileSync(new URL("../package.json", import.meta.url), "utf8");
const workflow = fs.readFileSync(new URL("../.github/workflows/fresh-shorts-gate.yml", import.meta.url), "utf8");

assert.match(sql, /security definer set search_path = public, pg_temp/i, "pinned search_path");
assert.match(sql, /perform public\.push_enqueue\(comment_author, new\.user_id, 'reactions'/, "uses the shared outbox gate with the reactions category");
assert.match(sql, /in \('dislike', 'disagree'\) then return new/, "negative reactions never notify");
assert.match(sql, /exception when others then return new/, "never blocks the reaction");
assert.match(sql, /revoke all on function public\.push_on_short_comment_reaction\(\) from public, anon, authenticated/);
assert.match(sql, /after insert on public\.short_comment_reactions/i);
assert.doesNotMatch(sql, /drop table|delete from|truncate/i);
assert.match(pkg, /"test:fresh-shorts-comment-reaction-push"/);
assert.match(workflow, /npm run test:fresh-shorts-comment-reaction-push/);
console.log("comment reaction push contract ok");
