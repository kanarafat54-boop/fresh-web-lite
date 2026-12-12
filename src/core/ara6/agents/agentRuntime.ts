import type { AraAgent, AgentExecutionResult, AgentTask } from "./agent.js";
import { toolRegistry } from "../toolRegistry.js";
import { authorizeAgentAction } from "./agentRoles.js";
import { resolveFreshAgentTool } from "./freshAgentToolPolicy.mjs";
import { createFreshUntrustedContextEnvelope, evaluateFreshUntrustedInputUse } from "../freshTrustPropagation.mjs";

class AgentRuntime {
  private agents: AraAgent[] = [];

  register(agent: AraAgent): void {
    if (this.get(agent.id)) return;
    this.agents.push(agent);
  }

  list(): AraAgent[] { return this.agents; }
  get(id: string): AraAgent | undefined { return this.agents.find((agent) => agent.id === id); }

  async execute(agentId: string, task: AgentTask): Promise<AgentExecutionResult> {
    const agent = this.get(agentId);
    if (!agent) return { accepted: false, error: `Agent '${agentId}' is not registered.` };

    const freshAi = task.metadata?.freshAi === true;
    if (freshAi) {
      const decisions = Array.isArray(task.metadata?.truthDecisions) ? task.metadata.truthDecisions as Array<{ claimId:string; decision:string; actionable:boolean }> : [];
      if (!decisions.length) return { accepted: false, error: "TRUEMODE decision evidence is required before ARA6 tool execution." };
      if (decisions.some((decision) => decision.decision === "BLOCK_ACTION" || decision.actionable !== true)) {
        return { accepted: false, error: `TRUEMODE blocked ARA6 tool execution for ${decisions.filter((decision) => decision.decision === "BLOCK_ACTION" || decision.actionable !== true).map((decision) => decision.claimId).join(", ")}.` };
      }
    }
    // Resolve only from this agent's declared allowlist; task text never selects tools.
    const selection = resolveFreshAgentTool({
      agentToolIds: agent.tools,
      requestedToolId: task.toolId,
      tools: toolRegistry.list().map(({ id, enabled }) => ({ id, enabled })),
    });
    if (selection.allowed === false) {
      return { accepted: false, error: "Agent tool policy refused '" + agentId + "': " + selection.reason };
    }
    if (!selection.toolId) {
      return { accepted: false, error: "Agent tool policy refused '" + agentId + "': selected tool is unavailable." };
    }
    const toolId = selection.toolId;
    const tool = toolRegistry.get(toolId);
    if (!tool || !tool.enabled) return { accepted: false, error: "Agent tool policy refused '" + agentId + "': selected tool is unavailable." };

    // Agent task text and payloads may originate from users, models, retrieval or tools.
    // Treat them as untrusted by default. Caller-supplied booleans are not proof
    // that a trusted UI displayed and reviewed the exact action-bound payload.
    const trustDecision = evaluateFreshUntrustedInputUse({
      untrustedInput: true,
      sideEffect: tool.policy?.sideEffect === true,
      approved: task.approved === true,
      untrustedInputReviewed: false,
    });
    if (!trustDecision.allowed) {
      return { accepted: false, error: "Agent trust policy refused '" + toolId + "': agent task content is untrusted; side-effect execution remains blocked until a trusted, action-bound review record is implemented." };
    }

    // Role gate adds purpose, authority, production, write, finance and approval checks.
    {
      const authorization = authorizeAgentAction({
        agentId,
        tool: { id: tool.id, category: tool.category, sideEffect: tool.policy?.sideEffect, requiresApproval: tool.policy?.requiresApproval },
        approved: task.approved,
        requestId: task.requestId,
        taskId: task.taskId,
      });
      if (!authorization.allowed) return { accepted: false, error: `Agent role policy refused '${toolId}': ${authorization.reason}` };
    }

    const inherited = task.metadata?.untrustedContext;
    const inheritedSources = inherited && typeof inherited === "object" && Array.isArray((inherited as { sources?: unknown[] }).sources)
      ? ((inherited as { sources: Array<{ source?: unknown; excerpt?: unknown }> }).sources).map((source) => ({
          source: typeof source.source === "string" ? source.source : "inherited-untrusted-source",
          text: typeof source.excerpt === "string" ? source.excerpt : "",
        }))
      : [];
    let taskInputText = "";
    try { taskInputText = typeof task.input === "string" ? task.input : JSON.stringify(task.input ?? null) ?? ""; }
    catch { taskInputText = "[non-serializable task input]"; }
    const untrustedContext = createFreshUntrustedContextEnvelope({
      stage: "agent-handoff",
      value: { action: task.action, input: task.input ?? null, inherited: inherited ?? null },
      sources: [
        { source: "agent-task-action", text: task.action },
        { source: "agent-task-input", text: taskInputText },
        ...inheritedSources,
      ],
    });

    const incomingTrust = task.metadata?.untrustedContext as { sources?: Array<{ source?: string; text?: string; excerpt?: string }> } | undefined;
    const taskTrustEnvelope = createFreshUntrustedContextEnvelope({
      stage: "agent-task-input",
      value: { action: task.action, input: task.input },
      sources: Array.isArray(incomingTrust?.sources) ? incomingTrust.sources.map(source => ({ source: source.source ?? "upstream-untrusted", text: source.text ?? source.excerpt ?? "" })) : [{ source: "agent-task", text: task.action + " " + (typeof task.input === "string" ? task.input : JSON.stringify(task.input ?? null)) }],
    });

    agent.status = "working";
    try {
      const result = await toolRegistry.execute(toolId, { action: task.action, input: task.input }, {
        agentId,
        taskId: task.taskId,
        requestId: task.requestId,
        approved: task.approved,
        metadata: { ...(task.metadata ?? {}), untrustedInputTrust: "untrusted", untrustedContext: taskTrustEnvelope },
        untrustedContext,
      });
      return { accepted: result.status === "completed", result };
    } finally {
      agent.status = "idle";
    }
  }

}

export const agentRuntime = new AgentRuntime();
