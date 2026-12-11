export type FreshInjectionSource = { source?: unknown; text?: unknown };
export type FreshInjectionFinding = { source: string; category: string; excerpt: string };

export function inspectFreshUntrustedContent(sources: readonly FreshInjectionSource[]): FreshInjectionFinding[];
export function assertFreshUntrustedContentPolicy(sources: readonly FreshInjectionSource[]): { allowed: true; findings: [] };
