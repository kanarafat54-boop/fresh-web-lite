/**
 * The visible Origin mark on a Short. It only restates what the file fingerprint proves: which account registered
 * these exact bytes on Fresh first, and when. It never says a video is true or original, and a Short with no
 * fingerprint shows no mark at all (absence is not a warning).
 */
import type { FingerprintInfo, OriginVerdict } from "./originVerification";

export type OriginMark = { tone: "ok" | "note"; label: string; line: string };

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export function originMark(verdict: OriginVerdict, own: FingerprintInfo | null, authorUsername: string | null): OriginMark | null {
  switch (verdict.kind) {
    case "unregistered":
      return null;
    case "first":
      return { tone: "ok", label: "First on Fresh", line: `Origin: this exact file was first registered on Fresh${own ? ` on ${day(own.registeredAt)}` : ""}${authorUsername ? ` by @${authorUsername}` : ""}.` };
    case "creator-earlier":
      return { tone: "ok", label: "Creator's earlier file", line: "Origin: the creator registered this exact file earlier on Fresh." };
    case "earlier-copy": {
      const by = verdict.first.username ? `@${verdict.first.username}` : "another creator";
      return { tone: "note", label: "Earlier copy exists", line: `Origin: an identical file was registered earlier on Fresh by ${by} (${day(verdict.first.registeredAt)}).` };
    }
  }
}
