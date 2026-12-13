export type FreshAgentToolResolution =
  | { allowed: true; toolId: string }
  | { allowed: false; code: string; reason: string };

export function resolveFreshAgentTool(args: {
  agentToolIds?: readonly unknown[];
  requestedToolId?: unknown;
  tools?: readonly { id?: unknown; enabled?: unknown }[];
}): FreshAgentToolResolution;
