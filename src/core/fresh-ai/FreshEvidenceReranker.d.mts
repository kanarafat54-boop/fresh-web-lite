import type { Evidence } from "./FreshAIArchitecture.js";
export function rankFreshEvidence(query: string, evidence?: Evidence[], options?: { now?: Date | string; limit?: number; perSourceLimit?: number }): Evidence[];
export function filterFreshRelevantSources<T extends { title?: string; snippet?: string }>(query: string, sources?: T[]): T[];
