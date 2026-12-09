export interface FreshUntrustedInputUse {
  untrustedInput?: boolean;
  sideEffect?: boolean;
  approved?: boolean;
  untrustedInputReviewed?: boolean;
}
export function evaluateFreshUntrustedInputUse(args?: FreshUntrustedInputUse): { allowed: boolean; reason: string };
export function createFreshUntrustedOutputEnvelope(args: { value: unknown; toolId: string; findings?: Array<{ source: string; category: string; excerpt: string }> }): { trust: "untrusted"; sourceToolId: string; value: unknown; findings: Array<{ source: string; category: string; excerpt: string }> };
