import assert from "node:assert/strict";
import fs from "node:fs";
import { seriesPosition, partLabel, readSeriesAutoplay, SERIES_AUTOPLAY_KEY } from "../src/features/fresh-flow/core/shortsSeries.ts";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const stream = read("../src/features/fresh-flow/components/FreshFlowShortsStream.tsx");
const pkg = read("../package.json");
const workflow = read("../.github/workflows/fresh-shorts-gate.yml");

const lists = [
  { id: "solo", title: "Just one", shortIds: ["a"] },
  { id: "p1", title: "Cooking basics", shortIds: ["x", "y", "z"] },
  { id: "p2", title: "Other", shortIds: ["y", "q"] },
];
assert.equal(seriesPosition(lists, "a"), null, "a one-Short playlist is not a series");
assert.equal(seriesPosition(lists, "none"), null, "a Short in no playlist has no series");
const first = seriesPosition(lists, "x");
assert.deepEqual({ part: first.part, total: first.total, prev: first.prevId, next: first.nextId }, { part: 1, total: 3, prev: null, next: "y" });
const middle = seriesPosition(lists, "y");
assert.equal(middle.playlistId, "p1", "the creator's first playlist wins");
assert.equal(partLabel(middle), "Part 2 of 3");
assert.deepEqual([middle.prevId, middle.nextId], ["x", "z"]);
const last = seriesPosition(lists, "z");
assert.equal(last.nextId, null, "the last part has no next");
assert.equal(readSeriesAutoplay({ getItem: () => null }), true, "autoplay defaults on");
assert.equal(readSeriesAutoplay({ getItem: (k) => (k === SERIES_AUTOPLAY_KEY ? "off" : null) }), false);
assert.equal(readSeriesAutoplay(null), true, "no storage falls back to on");

// wiring in the player
assert.match(stream, /loadCreatorPlaylists\(activeAuthorId\)/, "playlists are read once per creator");
assert.match(stream, /seriesPosition\(seriesByAuthor\[activeAuthorId\] \?\? \[\], activeShortId\)/);
assert.match(stream, /index === currentIndex && activeSeries && \(/, "only the playing Short shows the Part chip");
assert.match(stream, /partLabel\(activeSeries\)/);
assert.match(stream, /requestOpenShort\(activeSeries\.nextId\)/, "a finished part opens the next part");
assert.match(stream, /loop=\{!autoAdvance && !\(index === currentIndex && seriesAutoplay && activeSeries\?\.nextId\)\}/, "the video stops looping so it can finish");
assert.match(stream, /Playlist autoplay: On/);

assert.match(pkg, /"test:fresh-shorts-series"/);
assert.match(workflow, /npm run test:fresh-shorts-series/);
console.log("Playlist series contract ok");
