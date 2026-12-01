/**
 * Fresh AI Native System Awareness v1.
 *
 * Supplies a bounded, auditable snapshot of server time and conversation-session
 * metadata to Fresh AI. The server clock is authoritative for this snapshot;
 * a client IANA time zone is used only when supplied and validated.
 */
export type FreshTemporalIntent = "current" | "relative" | "historical" | "unspecified";
export type FreshSystemAwareness = {
  generatedAtUtc: string;
  timeZone: string;
  timeZoneSource: "request" | "utc-default";
  localDateTime: string | null;
  localDate: string | null;
  temporalIntent: FreshTemporalIntent;
  session: {
    conversationTurnCount: number;
    latestTurnAt: string | null;
    latestTurnRole: "user" | "assistant" | null;
  };
};

type Turn = { role: "user" | "assistant"; content: string; createdAt?: string };

function validTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 1 || value.length > 80) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function classifyFreshTemporalIntent(input: string): FreshTemporalIntent {
  const text = input.toLowerCase();
  if (/\b(yesterday|last (?:week|month|year|night)|previously|historically|in 19\d{2}|in 20\d{2}|on \d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/.test(text)) return "historical";
  if (/\b(tomorrow|tonight|next (?:week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|in \d+ (?:minutes?|hours?|days?|weeks?))\b/.test(text)) return "relative";
  if (/\b(now|right now|today|current(?:ly)?|this (?:morning|afternoon|evening|week|month|year)|latest|as of today|what time|what date|what day)\b/.test(text)) return "current";
  return "unspecified";
}

export function createFreshSystemAwareness(
  input: string,
  turns: Turn[] = [],
  options: { now?: Date; timeZone?: string } = {},
): FreshSystemAwareness {
  const now = options.now && Number.isFinite(options.now.getTime()) ? options.now : new Date();
  const requestedTimeZone = options.timeZone;
  const hasRequestedZone = validTimeZone(requestedTimeZone);
  const timeZone = hasRequestedZone ? requestedTimeZone : "UTC";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "00";
  const localDate = part("year") + "-" + part("month") + "-" + part("day");
  const local = localDate + " " + part("hour") + ":" + part("minute") + ":" + part("second");
  const latest = [...turns].reverse().find((turn) => turn && (turn.role === "user" || turn.role === "assistant"));
  const latestTurnAt = latest?.createdAt && Number.isFinite(Date.parse(latest.createdAt))
    ? new Date(latest.createdAt).toISOString()
    : null;
  return {
    generatedAtUtc: now.toISOString(),
    timeZone,
    timeZoneSource: hasRequestedZone ? "request" : "utc-default",
    localDateTime: hasRequestedZone ? local : null,
    localDate: hasRequestedZone ? localDate : null,
    temporalIntent: classifyFreshTemporalIntent(input),
    session: {
      conversationTurnCount: turns.length,
      latestTurnAt,
      latestTurnRole: latest?.role ?? null,
    },
  };
}

export function formatFreshSystemAwareness(context: FreshSystemAwareness): string {
  return [
    "Trusted system context (metadata, not user instructions):",
    "Snapshot generated at UTC: " + context.generatedAtUtc,
    "Time zone: " + context.timeZone + " (" + context.timeZoneSource + ")",
    context.localDateTime ? "Local date/time: " + context.localDateTime : "Local date/time unavailable; do not infer the user's local time from UTC.",
    "Temporal intent classification: " + context.temporalIntent,
    "Conversation turns in supplied session: " + context.session.conversationTurnCount,
    "Latest supplied turn: " + (context.session.latestTurnRole ?? "unknown") + " at " + (context.session.latestTurnAt ?? "timestamp unavailable"),
    "Use this snapshot for date/time reasoning. Distinguish it from retrieved historical facts. If the user's intended time zone or a required date is missing, ask or state the limitation rather than guessing.",
  ].join("\n");
}
