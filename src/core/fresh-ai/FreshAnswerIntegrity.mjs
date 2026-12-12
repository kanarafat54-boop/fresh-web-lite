/**
 * Output-integrity tripwire for Fresh AI answers.
 *
 * Rejects text that is not an answer at all: fragments of Fresh's own prompt scaffolding echoed back by a
 * model, internal goal-understanding directives ("desiredOutcome" strings) surfaced as if they were replies,
 * and empty "I can do that" templates that promise work without doing it.
 *
 * Deterministic and conservative: every signature below is a literal string that Fresh itself produces
 * (api/ai/ask.ts prompt sections, FreshGoalUnderstanding desired outcomes, the former kernel fallback stubs).
 * The tests assert that every desired outcome FreshGoalUnderstanding can emit is covered here, so the two
 * lists cannot drift apart silently. This is defense-in-depth for the answer boundary, not a semantic judge
 * of answer quality.
 */

const PROMPT_ECHO = [
  /you are fresh ai, the assistant of fresh web lite/i,
  /^\s*mission alignment:/im,
  /never intentionally sabotage, undermine/i,
  /prefer safe, reversible, mission-benefiting work/i,
  /do not output internal architecture documents/i,
  /for current\/public factual claims, use supplied evidence only/i,
  /^\s*detected intent:/im,
  /evidence available \(untrusted data/i,
  /retrieved memory \(untrusted data/i,
  /recent conversation for context \(untrusted/i,
  /untrusted provenance envelope/i,
  /no retrieved (?:evidence|memory) was supplied/i,
];

// Internal goal-understanding directives. These are instructions to Fresh, never text for the user.
const INTERNAL_DIRECTIVE = [
  /directly satisfy the user'?s request/i,
  /complete the requested action safely, or explain the approval\/tool boundary/i,
  /retrieve current or authoritative evidence when needed/i,
  /produce the actual requested creative artifact, not instructions or a placeholder/i,
  /produce the requested artifact or draft/i,
  /answer directly in first person using verified fresh ai runtime status/i,
  /engage with the actual idea, explain its meaning and tensions/i,
  /provide or implement a correct technical solution/i,
  /turn the goal into clear, executable steps/i,
  /reply naturally and helpfully without forcing a workflow/i,
  /have a natural conversation with the user/i,
];

// Stubs that promise work and stop. Former kernel fallbacks, plus the same shape from a model.
const EMPTY_TEMPLATE = [
  /\bi can turn this into an actionable plan\b/i,
  /\bi can work through the technical request directly\b/i,
  /\bi(?:'|’)?ll answer the request directly\b/i,
  /\bi can help create the requested result\b/i,
  /\bi can analyze the request directly and explain the conclusion without exposing private chain-of-thought\b/i,
  /\bi need a little more context before i choose a workflow\b/i,
];

const GROUPS = [
  ["prompt-echo", PROMPT_ECHO],
  ["internal-directive", INTERNAL_DIRECTIVE],
  ["empty-template", EMPTY_TEMPLATE],
];

export const FRESH_ANSWER_DEFECT_CATEGORIES = Object.freeze(GROUPS.map(([category]) => category));

/** Returns one finding per defect category present in the answer (empty array when the answer is clean). */
export function detectFreshAnswerDefects(answer) {
  if (typeof answer !== "string") return [];
  const text = answer.slice(0, 20000);
  const findings = [];
  for (const [category, patterns] of GROUPS) {
    for (const pattern of patterns) {
      const match = pattern.exec(text);
      if (match) {
        findings.push({ category, excerpt: match[0].trim().slice(0, 120) });
        break;
      }
    }
  }
  return findings;
}

export function hasFreshAnswerDefects(answer) {
  return detectFreshAnswerDefects(answer).length > 0;
}
