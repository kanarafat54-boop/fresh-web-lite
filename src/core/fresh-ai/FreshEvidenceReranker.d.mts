import type { Evidence } from "./FreshAIArchitecture.js";
export function rankFreshEvidence(query: string, evidence?: Evidence[], options?: { now?: Date | string; limit?: number; perSourceLimit?: number }): Evidence[];
