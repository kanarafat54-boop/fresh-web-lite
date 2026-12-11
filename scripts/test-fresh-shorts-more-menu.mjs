import assert from "node:assert/strict";
import fs from "node:fs";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const stream = read("src/features/fresh-flow/components/FreshFlowShortsStream.tsx");
const css = read("src/features/fresh-flow/components/shortsFullscreen.css");

const start = stream.indexOf('role="group" aria-label="More actions"');
assert.ok(start > 0, "More actions menu must exist");
const end = stream.indexOf("\n                  </div>\n                )}", start);
const menu = stream.slice(start, end);

// Preservation: all 30 original controls remain, plus Add to collection and the creator download-permission control (32 buttons total).
assert.equal((menu.match(/<button/g) ?? []).length, 56, "the More menu keeps every control (including the three viewer caption controls and the playlist autoplay switch); Remix, Add to Collection and Report now live once, in the Quick actions grid");
assert.equal((menu.match(/ADVANCED_ACTIONS\.filter\(\(a\) => a\.id !== "remix"\)\.map/g) ?? []).length, 1, "Quote, Duet, Duet, Collaborate, Edit tools, Captions and Effects remain");
assert.equal((menu.match(/<div/g) ?? []).length, 1, "the only wrapper is the Quick actions grid; every other row stays a direct child of the menu");

// Every capability is still reachable by its original label.
const labels = [
  "Send gift", "Ask Fresh AI", "Mute sound", "Playback speed", "Captions: On", "Write captions", "Upload captions",
  "Context and sources", "Why am I seeing this?", "Predictions", "Origin", "Credit trail", "Healthy viewing", "Sources", "Look around", "Voice control", "Chapters", "Turn into…", "Cinema mode", "Cinematic", "Review queue", "Saved Shorts", "Watch history",
  "Add to Collection", "Privacy and safety", "Comments here: everyone", "Comments here: people I follow", "Comments here: off", "Allow downloads:",
  "Show more like this", "Show less like this", "Hide topic", "Manage recommendations", "Not interested", "Mute @", "Block @", "Blocked accounts", "Report",
];
for (const label of labels) assert.ok(menu.includes(label), `menu still offers "${label}"`);

// Headings, in order, with the right controls beneath each.
const headings = ["Support and explore", "Playback and captions", "About this Short", "Your library and privacy", "Moderation", "Your Short", "Create from this Short", "Your feed and safety"];
const at = (text) => { const index = menu.indexOf(`sectionHeading(`) >= 0 ? menu.indexOf(`", "${text}")`) : -1; assert.ok(index >= 0, `heading "${text}" exists`); return index; };
const positions = headings.map(at);
assert.deepEqual([...positions].sort((a, b) => a - b), positions, "headings appear in the intended order");
const under = (heading, label, next) => {
  const where = menu.indexOf(label, at(heading));
  assert.ok(where > at(heading) && (!next || where < at(next)), `"${label}" sits under "${heading}"`);
};
under("Support and explore", "Send gift", "Playback and captions");
under("Support and explore", "Ask Fresh AI", "Playback and captions");
under("Playback and captions", "Mute sound", "About this Short");
under("Playback and captions", "Playback speed", "About this Short");
under("About this Short", "Context and sources", "Your library and privacy");
under("About this Short", "Origin", "Your library and privacy");
under("About this Short", "Credit trail", "Your library and privacy");
under("Your library and privacy", "Saved Shorts", "Moderation");
under("Your library and privacy", "Privacy and safety", "Moderation");
under("Moderation", "Review queue", "Your Short");
under("Your Short", "Comments here: off", "Create from this Short");
under("Your Short", "Allow downloads:", "Create from this Short");
under("Create from this Short", "ADVANCED_ACTIONS.filter", "Your feed and safety");
under("Your feed and safety", "Not interested");
under("Your feed and safety", "Block @");

// Signed-in-only and reviewer-only headings must not show for people who cannot use the controls beneath them.
assert.match(menu, /\{user && !isGuest \? sectionHeading\("library", "Your library and privacy"\) : null\}/);
assert.match(menu, /\{user && !isGuest && isReviewer\(user\.role\) \? sectionHeading\("moderation", "Moderation"\) : null\}/);

// Headings are labels: styled, and not styled as the button rows.
assert.match(css, /\.fresh-flow-advanced-heading\s*\{[^}]*text-transform: uppercase/);
// Quick actions grid (the "More Actions" card in the UI references): six tiles that reuse existing handlers.
const qStart = menu.indexOf('className="fresh-flow-quick-actions"');
assert.ok(qStart >= 0 && qStart < menu.indexOf('sectionHeading("support", "Support and explore")'), "Quick actions sit at the top of the More menu");
const quick = menu.slice(qStart, menu.indexOf("</div>", qStart));
assert.equal((quick.match(/<button/g) ?? []).length, 11, "ten Quick action tiles (Save moment and Ask about this added) (Save and Repost moved off the rail into this grid) plus the creator-only Your Short tile");
assert.match(quick, /short\.authorId === user\.id \? \(\s*<button[\s\S]{0,120}setYourShortId\(short\.id\)/, "Your Short tile is creator-only and opens the existing controls sheet");
for (const [label, handler] of [["Download", "downloadShort(short)"], ["Remix", 'openAdvanced("remix", short)'], ["Add to Collection", "setCollectionShortId(short.id)"], ["Use Sound", 'setTopicPage({ kind: "sound"'], ["Follow Creator", "handleFollow(short)"], ["Report", "setReportTarget(short)"]]) {
  assert.ok(quick.includes(`<span>${label}</span>`), `Quick action "${label}" exists`);
  assert.ok(quick.includes(handler), `"${label}" reuses the existing handler ${handler}`);
}
assert.match(quick, /\{short\.allowDownload \? \(/, "Download only appears when the creator allowed it");
assert.match(quick, /\{user && !isGuest \? \(/, "Add to Collection needs a signed-in account, like the full menu row");
assert.match(quick, /\{short\.soundName \? \(/, "Use Sound only appears when the Short has a sound");
assert.match(quick, /short\.authorId !== user\?\.id && !followingAuthors\.has\(short\.authorId\)/, "Follow Creator is hidden for your own Short and for creators you follow");
assert.match(css, /\.fresh-flow-quick-actions\s*\{[^}]*grid-template-columns: repeat\(3/, "Quick actions are a three-column tile grid");
console.log("Shorts More menu grouping: PASS");

// Gesture shortcuts into the More actions panel (triple tap). Press-and-hold also opens it.
{
  const stream = (await import("node:fs")).readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
  const gestureChecks = [
    ["tap tracker counts taps", /lastTapRef = useRef<\{ id: string; at: number; count: number \}/.test(stream)],
    ["double tap still likes", /count === 1 && now - last\.at < DOUBLE_TAP_MS[\s\S]{0,400}handleReaction\(short\.id, "like"/.test(stream)],
    ["triple tap opens More actions", /count === 2 && now - last\.at < DOUBLE_TAP_MS[\s\S]{0,200}setAdvancedOpen\(true\)/.test(stream)],
    ["press and hold (left and middle of the video) opens More actions", /function startHold[\s\S]{0,1200}setAdvancedOpen\(true\)/.test(stream) && /onPointerDown=\{\(event\) => startHold\(event, short, index\)\}/.test(stream)],
    ["press and hold on the right third plays at 2x instead", /isHoldSpeedZone\(event\.clientX/.test(stream) && /HOLD_SPEED_RATE/.test(stream)],
    ["a hold does not also toggle playback", /holdFiredRef\.current\) \{ holdFiredRef\.current = false; return; \}/.test(stream)],
    ["playback speed stays reachable from the More menu", /setPlaybackFor\(\{ index, rate[\s\S]{0,200}Playback speed/.test(stream)],
  ];
  for (const [name, ok] of gestureChecks) {
    if (!ok) { console.error(`FAIL gesture: ${name}`); process.exitCode = 1; } else console.log(`ok gesture: ${name}`);
  }
}

// Rail: Remix lives on the rail, Download only in More; Follow is a + badge on the creator photo.
{
  const stream = (await import("node:fs")).readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
  const rail = stream.slice(stream.indexOf('<div className="fresh-flow-actions">'), stream.indexOf('className="fresh-flow-more-button fresh-flow-more-hidden"'));
  const checks = [
    ["rail no longer repeats Remix (it lives in More actions)", !/aria-label="Remix"/.test(rail)],
    ["More actions stays reachable for keyboards", /fresh-flow-more-hidden[\s\S]{0,200}aria-label="More actions"/.test(stream)],
    ["rail ends with the sound disc", /fresh-flow-sound-disc/.test(stream)],
    ["Remix is not repeated in the list", /ADVANCED_ACTIONS\.filter\(\(a\) => a\.id !== "remix"\)/.test(stream)],
    ["rail has no Download button", !/Download Short|downloadShort/.test(rail)],
    ["More still has Download", /<span>Download<\/span>/.test(stream)],
    ["Follow is icon-only (no 'Follow' text)", !/<span>Follow<\/span><\/>/.test(stream)],
  ];
  for (const [name, ok] of checks) {
    if (!ok) { console.error(`FAIL rail: ${name}`); process.exitCode = 1; } else console.log(`ok rail: ${name}`);
  }
}

// Sections are collapsible: everyday ones open, the long tail collapsed, nothing removed.
{
  const stream = (await import("node:fs")).readFileSync("src/features/fresh-flow/components/FreshFlowShortsStream.tsx", "utf8");
  const checks = [
    ["collapsed by default: about, library, moderation, create, safety", /new Set\(\["about", "library", "moderation", "create", "safety"\]\)/.test(stream)],
    ["headings are accessible toggles", /aria-expanded=\{sectionOpen\(id\)\}[\s\S]{0,260}className="fresh-flow-advanced-heading"/.test(stream)],
    ["every heading is a toggle", (stream.match(/sectionHeading\("/g) ?? []).length === 8],
  ];
  for (const [name, ok] of checks) { if (!ok) { console.error(`FAIL sections: ${name}`); process.exitCode = 1; } else console.log(`ok sections: ${name}`); }
}

// Heart pop on like, and the More groups as compact small-icon grids.
{
  const fs = await import("node:fs");
  const picker = fs.readFileSync("src/features/reactions/components/ReactionPicker.tsx", "utf8");
  const css = fs.readFileSync("src/features/fresh-flow/components/shortsTargetLayout.css", "utf8");
  const checks = [
    ["heart pops only when the viewer adds a like", /if\(!myReaction\)setPop\(p=>p\+1\)/.test(picker) && /className=\{variant==="short"&&myReaction&&pop>0\?"heart-pop":undefined\}/.test(picker)],
    ["heart bursts into small hearts", (picker.match(/<i\/>/g) ?? []).length === 6 && /heart-sparks/.test(picker)],
    ["pop and burst keyframes exist and respect reduced motion", /@keyframes shorts-heart-pop/.test(css) && /@keyframes shorts-heart-spark/.test(css) && /prefers-reduced-motion: reduce[\s\S]{0,200}heart-pop/.test(css)],
    ["liked heart is a true red", /short-like-btn\.liked \{ color: #ff2d55; \}/.test(css)],
    ["More rows are 4-per-row icon tiles", /flex: 0 0 calc\(25% - 5px\)/.test(css) && /\.fresh-flow-menu-icon svg \{ width: 17px; height: 17px; \}/.test(css)],
  ];
  for (const [name, ok] of checks) { if (!ok) { console.error(`FAIL heart/grid: ${name}`); process.exitCode = 1; } else console.log(`ok heart/grid: ${name}`); }
}
