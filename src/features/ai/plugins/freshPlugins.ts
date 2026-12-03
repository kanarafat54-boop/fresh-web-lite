/**
 * Fresh AI plugins: a fixed allow-list of actions in the user's own apps (Gmail, Google Calendar, Slack).
 *
 * Fresh AI's reasoning stays Fresh-owned. Plugins only move the user's own data through a connector; they never send text to
 * an outside AI model. Each action builds its provider arguments from a few validated fields, so nothing the user or a
 * prompt supplies can pick a different tool or add extra arguments. Actions that change something outside Fresh
 * ("write") need the user to approve the exact arguments first (see the approval module on the server).
 */
export type PluginRisk = "read" | "write";
export type PluginActionId = "gmail.recent" | "calendar.upcoming" | "gmail.send" | "calendar.create" | "slack.post";

export type PluginAction = {
  id: PluginActionId;
  toolkit: "gmail" | "googlecalendar" | "slack";
  slug: string;
  label: string;
  risk: PluginRisk;
  description: string;
  fields: readonly { name: string; label: string; required: boolean; max: number; multiline?: boolean; hint?: string }[];
};

export const PLUGIN_ACTIONS: readonly PluginAction[] = [
  { id: "gmail.recent", toolkit: "gmail", slug: "GMAIL_FETCH_EMAILS", label: "Read recent email", risk: "read", description: "Fetch a few recent messages from your Gmail.",
    fields: [{ name: "query", label: "Gmail search (optional)", required: false, max: 200, hint: "for example: from:alex newer_than:7d" }] },
  { id: "calendar.upcoming", toolkit: "googlecalendar", slug: "GOOGLECALENDAR_FIND_EVENT", label: "See upcoming events", risk: "read", description: "List your next calendar events.",
    fields: [{ name: "days", label: "Days ahead (1-30)", required: false, max: 2 }] },
  { id: "gmail.send", toolkit: "gmail", slug: "GMAIL_SEND_EMAIL", label: "Send an email", risk: "write", description: "Send one email from your Gmail.",
    fields: [{ name: "to", label: "To (one address)", required: true, max: 254 }, { name: "subject", label: "Subject", required: true, max: 200 }, { name: "body", label: "Message", required: true, max: 8000, multiline: true }] },
  { id: "calendar.create", toolkit: "googlecalendar", slug: "GOOGLECALENDAR_CREATE_EVENT", label: "Add a calendar event", risk: "write", description: "Create one event on your primary calendar. No invitations are sent.",
    fields: [{ name: "summary", label: "Title", required: true, max: 200 }, { name: "start", label: "Start (YYYY-MM-DDTHH:MM)", required: true, max: 16 }, { name: "minutes", label: "Length in minutes (5-480)", required: false, max: 3 }, { name: "timezone", label: "Time zone (IANA, e.g. Africa/Kampala)", required: false, max: 64 }] },
  { id: "slack.post", toolkit: "slack", slug: "SLACK_SEND_MESSAGE", label: "Post to Slack", risk: "write", description: "Post one message to a Slack channel.",
    fields: [{ name: "channel", label: "Channel name or ID", required: true, max: 80 }, { name: "text", label: "Message", required: true, max: 3000, multiline: true }] },
];

export type PluginInput = Record<string, unknown>;
export type PluginPlan = { ok: true; action: PluginAction; args: Record<string, unknown>; summary: string[] } | { ok: false; error: string };

const clean = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]{2,}$/;
const LOCAL_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export function findAction(id: unknown): PluginAction | null {
  return PLUGIN_ACTIONS.find((a) => a.id === id) ?? null;
}

function validTimezone(tz: string): boolean {
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
}

/** Validates the user's fields and returns the exact provider arguments plus the human-readable lines the user approves. */
export function planAction(id: unknown, input: PluginInput, now: Date = new Date()): PluginPlan {
  const action = findAction(id);
  if (!action) return { ok: false, error: "Unknown plugin action." };
  const f = (name: string, max: number) => clean(input?.[name], max);
  for (const field of action.fields) if (field.required && !f(field.name, field.max)) return { ok: false, error: `${field.label} is required.` };

  switch (action.id) {
    case "gmail.recent": {
      const query = f("query", 200);
      return { ok: true, action, args: { query, max_results: 5, verbose: false }, summary: [`Read up to 5 recent emails${query ? ` matching "${query}"` : ""}`] };
    }
    case "calendar.upcoming": {
      const raw = f("days", 2);
      const days = raw ? Number(raw) : 7;
      if (!Number.isInteger(days) || days < 1 || days > 30) return { ok: false, error: "Days ahead must be a whole number from 1 to 30." };
      const max = new Date(now.getTime() + days * 86_400_000);
      return { ok: true, action, args: { time_min: now.toISOString(), time_max: max.toISOString(), max_results: 10, single_events: true, order_by: "startTime" }, summary: [`List up to 10 events in the next ${days} day${days === 1 ? "" : "s"}`] };
    }
    case "gmail.send": {
      const to = f("to", 254), subject = f("subject", 200), body = f("body", 8000);
      if (!EMAIL.test(to)) return { ok: false, error: "Enter exactly one valid email address." };
      if (/[\r\n]/.test(String(input?.subject ?? ""))) return { ok: false, error: "The subject must be one line." };
      return { ok: true, action, args: { recipient_email: to, subject, body, is_html: false }, summary: [`Send an email from your Gmail`, `To: ${to}`, `Subject: ${subject}`, `Message: ${body}`] };
    }
    case "calendar.create": {
      const summary = f("summary", 200), start = f("start", 16), tz = f("timezone", 64) || "UTC";
      const minutes = f("minutes", 3) ? Number(f("minutes", 3)) : 30;
      if (!LOCAL_DT.test(start) || Number.isNaN(Date.parse(`${start}:00Z`))) return { ok: false, error: "Start must look like 2026-12-05T14:30." };
      if (!validTimezone(tz)) return { ok: false, error: "That time zone is not recognised." };
      if (!Number.isInteger(minutes) || minutes < 5 || minutes > 480) return { ok: false, error: "Length must be 5 to 480 minutes." };
      return { ok: true, action, args: { summary, start_datetime: start, event_duration_minutes: minutes, timezone: tz, calendar_id: "primary", send_updates: "none" }, summary: ["Add an event to your primary calendar (no invitations sent)", `Title: ${summary}`, `Starts: ${start} (${tz})`, `Length: ${minutes} minutes`] };
    }
    case "slack.post": {
      const channel = f("channel", 80).replace(/^#/, ""), text = f("text", 3000);
      if (!/^[A-Za-z0-9._-]{1,80}$/.test(channel)) return { ok: false, error: "Channel must be a name or ID with no spaces." };
      return { ok: true, action, args: { channel, markdown_text: text }, summary: ["Post to Slack", `Channel: #${channel}`, `Message: ${text}`] };
    }
  }
}

/** Stable JSON (sorted keys) so the same arguments always hash the same. */
export function canonicalArgs(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalArgs).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value as object).sort().map((k) => `${JSON.stringify(k)}:${canonicalArgs((value as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(value);
}
