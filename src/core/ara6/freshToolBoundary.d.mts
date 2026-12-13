export interface FreshToolInputPolicy {
  allowedInputKeys?: readonly string[];
  allowStringInput?: boolean;
  maxBytes?: number;
}
export type FreshToolInputValidation =
  | { valid: true }
  | { valid: false; code: string; reason: string };
export function validateFreshToolBoundaryInput(args: {
  action: unknown;
  input?: unknown;
  policy?: FreshToolInputPolicy;
}): FreshToolInputValidation;
export interface FreshToolOutputInspection {
  trust: "untrusted";
  findings: Array<{ source: string; category: string; excerpt: string }>;
}
export function inspectFreshToolOutput(output: unknown): FreshToolOutputInspection;
