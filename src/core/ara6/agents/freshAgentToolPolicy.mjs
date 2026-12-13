/**
 * Resolve an agent tool strictly from its declared tool list.
 * Never search the global registry using natural-language task text.
 */
export function resolveFreshAgentTool({ agentToolIds, requestedToolId, tools }) {
  const declared = Array.isArray(agentToolIds) ? [...new Set(agentToolIds.filter(id => typeof id === "string" && id.trim()))] : [];
  if (!declared.length) return { allowed: false, code: "empty-agent-allowlist", reason: "Agent has no declared tool allowlist." };
  if (requestedToolId !== undefined && requestedToolId !== null) {
    if (typeof requestedToolId !== "string" || !declared.includes(requestedToolId)) {
      return { allowed: false, code: "tool-outside-agent-allowlist", reason: "Requested tool is not declared by this agent." };
    }
    const requested = (Array.isArray(tools) ? tools : []).find(tool => tool?.id === requestedToolId);
    if (!requested || requested.enabled !== true) return { allowed: false, code: "tool-unavailable", reason: "Requested tool is not registered and enabled." };
    return { allowed: true, toolId: requestedToolId };
  }
  const enabled = declared.filter(id => (Array.isArray(tools) ? tools : []).some(tool => tool?.id === id && tool.enabled === true));
  if (enabled.length !== 1) {
    return { allowed: false, code: enabled.length ? "ambiguous-agent-tools" : "no-enabled-agent-tools", reason: enabled.length ? "Agent has multiple enabled tools; the caller must select one explicitly." : "No declared agent tool is registered and enabled." };
  }
  return { allowed: true, toolId: enabled[0] };
}
