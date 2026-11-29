import assert from "node:assert/strict";
import fs from "node:fs";
import { parseVoiceCommand, readVoice, speechRecognitionCtor } from "../src/features/fresh-flow/core/shortsVoice.ts";

const cases = { "next": "next", "Next!": "next", "skip": "next", "go back": "previous", "previous": "previous", "pause": "pause", "resume": "play", "like this": "like", "save": "save", "save this": "save", "show comments": "comments", "ask fresh": "ask", "cinema mode": "cinema", "exit cinema": "exit-cinema", "stop listening": "stop" };
for (const [said, want] of Object.entries(cases)) assert.equal(parseVoiceCommand(said), want, `"${said}" -> ${want}`);
assert.equal(parseVoiceCommand("I think the next thing we should do is to go to lunch"), null, "long sentences are conversation");
assert.equal(parseVoiceCommand(""), null);
assert.equal(parseVoiceCommand("hello there"), null);
assert.equal(parseVoiceCommand(undefined), null);
assert.equal(readVoice({ getItem: () => null }), false, "off by default");
assert.equal(readVoice({ getItem: () => "on" }), true);
assert.equal(readVoice({ getItem() { throw new Error("x"); } }), false);
assert.equal(speechRecognitionCtor({}), null, "unsupported browsers get no control");
function Fake() {}
assert.equal(speechRecognitionCtor({ webkitSpeechRecognition: Fake }), Fake);
const comp = fs.readFileSync("src/features/fresh-flow/components/ShortsVoiceControl.tsx", "utf8");
assert.match(comp, /Listening/, "a visible indicator shows while the microphone is on");
assert.match(comp, /recognition\.stop\(\)/, "listening stops when the screen is left");
assert.doesNotMatch(comp, /localStorage|fetch\(|supabase/, "transcripts are never stored or sent");
console.log("Shorts voice control tests passed.");
