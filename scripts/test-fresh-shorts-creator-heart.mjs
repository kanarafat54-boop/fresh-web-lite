import assert from "node:assert/strict";
import fs from "node:fs";

const component = fs.readFileSync(new URL("../src/features/comments/components/CommentPanel.tsx", import.meta.url), "utf8");
const styles = fs.readFileSync(new URL("../src/features/comments/components/CommentPanel.css", import.meta.url), "utf8");
const workflow = fs.readFileSync(new URL("../.github/workflows/fresh-shorts-gate.yml", import.meta.url), "utf8");
const pkg = fs.readFileSync(new URL("../package.json", import.meta.url), "utf8");

assert.match(component, /const \[reactorIds, setReactorIds\]/, "panel keeps who reacted per comment");
assert.match(component, /reactors\[row\.comment_id\]/, "reactor ids come from the reaction rows already loaded");
assert.match(component, /aria-label="Liked by creator"/, "creator heart is announced");
assert.match(component, /reactorIds\[comment\.id\]\?\.includes\(shortAuthorId\)/, "viewers see the heart when the creator reacted");
assert.match(component, /user\?\.id === shortAuthorId \? Boolean\(reactions\[comment\.id\]\?\.mine\)/, "the creator sees their own reaction live, including removal");
assert.match(component, /comment\.author_id !== shortAuthorId/, "creator's own comments do not get a heart");
assert.match(styles, /\.comment-creator-heart/, "heart badge is styled");
assert.match(pkg, /"test:fresh-shorts-creator-heart"/);
assert.match(workflow, /npm run test:fresh-shorts-creator-heart/);
console.log("creator heart contract ok");
