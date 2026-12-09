import type { Evidence, FreshClaim } from "./FreshAIArchitecture.js";
export type GroundedFreshClaim = FreshClaim & {
  support: { status: "source-aligned" | "unsupported"; evidenceIds: string[]; matchedTerms: string[] };
  correctness: "not-assessed";
};
export function groundFreshAnswer(answer: string, evidence?: Evidence[]): GroundedFreshClaim[];
export function summarizeFreshGrounding(claims: GroundedFreshClaim[]): { claimCount: number; sourceAlignedCount: number; unsupportedCount: number; correctnessAssessedCount: number };
