export type FreshAnswerDefectCategory = "prompt-echo" | "internal-directive" | "empty-template";
export type FreshAnswerDefect = { category: FreshAnswerDefectCategory; excerpt: string };

export const FRESH_ANSWER_DEFECT_CATEGORIES: readonly FreshAnswerDefectCategory[];
export function detectFreshAnswerDefects(answer: unknown): FreshAnswerDefect[];
export function hasFreshAnswerDefects(answer: unknown): boolean;
