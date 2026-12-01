/**
 * Voice control for Fresh Shorts. Opt-in and off by default. Listening only runs while the switch is on, uses the
 * browser's own speech recognition, and turns off when the screen is left. Only these exact phrases do anything;
 * everything else heard is ignored and never stored.
 */
export type VoiceCommand = "next" | "previous" | "pause" | "play" | "like" | "save" | "comments" | "ask" | "cinema" | "exit-cinema" | "stop";

const PHRASES: Array<[VoiceCommand, RegExp]> = [
  ["exit-cinema", /\b(exit|leave|end)\s+cinema\b/],
  ["cinema", /\bcinema(\s+mode)?\b/],
  ["stop", /\b(stop|turn off)\s+(listening|voice)\b/],
  ["ask", /\bask\s+(fresh|fresh ai|about this|about that)\b/],
  ["comments", /\b(show|open)\s+comments?\b|^comments?$/],
  ["save", /\bsave\s+(this|it|short)?\b|^save$/],
  ["like", /\b(like|love)\s+(this|it)?\b|^like$/],
  ["previous", /\b(previous|go back|last one|back)\b/],
  ["next", /\b(next|skip|swipe up|go on)\b/],
  ["pause", /\b(pause|hold on)\b/],
  ["play", /\b(play|resume|continue)\b/],
];

/** The command in a spoken phrase, or null. Matching is on the whole phrase, lower-cased, so chatter is ignored. */
export function parseVoiceCommand(transcript: string): VoiceCommand | null {
  const text = String(transcript ?? "").toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!text || text.split(" ").length > 5) return null; // long sentences are conversation, not commands
  for (const [command, pattern] of PHRASES) if (pattern.test(text)) return command;
  return null;
}

export const VOICE_KEY = "fresh-flow-voice";
export function readVoice(storage: Pick<Storage, "getItem"> | null): boolean {
  try { return storage?.getItem(VOICE_KEY) === "on"; } catch { return false; }
}

type SpeechCtor = new () => { continuous: boolean; interimResults: boolean; lang: string; onresult: ((e: any) => void) | null; onend: (() => void) | null; onerror: ((e: any) => void) | null; start(): void; stop(): void };
export function speechRecognitionCtor(win: unknown): SpeechCtor | null {
  const w = win as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor } | null;
  return w?.SpeechRecognition ?? w?.webkitSpeechRecognition ?? null;
}
