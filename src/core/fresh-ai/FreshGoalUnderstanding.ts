/**
 * Fresh-owned goal understanding.
 *
 * This boundary is intentionally provider-independent. It produces an actionable
 * interpretation from the request and conversation without making an external
 * model the identity or decision-maker of Fresh AI. A trained fresh-unified-1
 * checkpoint can replace/augment the scorer behind this stable contract later.
 */
import type { FreshConversationTurn, FreshGoalInterpretation, FreshIntent } from "./FreshAIArchitecture.js";

const INTENTS: FreshIntent[] = ["chat", "answer", "research", "create", "code", "design", "analyze", "plan", "act", "learn", "discover"];
const patterns: Array<[FreshIntent, RegExp[]]> = [
  ["chat", [/^(hi|hello|hey|hiya|yo)\b/i, /\bhow are you\b/i, /\bcan we chat\b/i, /\bjust chatting\b/i]],
  ["research", [/\bresearch\b/i, /\binvestigate\b/i, /\bfact[- ]?check\b/i, /\bverify\b/i, /\bsources?\b/i, /\bevidence\b/i, /\bcitation\b/i, /\baccording to\b/i, /\bnews\b/i, /\btrending\b/i, /\bwhat(?:s| is) happening\b/i, /\bwhat(?:s| is) going on\b/i, /\bworld(?:wide|wide)?\b/i, /\bacross the world\b/i, /\bglobal\b/i, /\blatest\b/i, /\btoday\b/i, /\bright now\b/i]],
  ["code", [/\b(code|coding|program|programming|debug|debugging|refactor|implement|compile|typescript|javascript|python|sql)\b/i, /\b(?:write|build|integrate)\b[\s\S]{0,40}\b(?:api|endpoint|client|request handler)\b/i, /\bfix (this|the) (bug|error)\b/i]],
  ["design", [/\b(ui|ux|interface|layout|wireframe|design system)\b/i, /\bdesign\b/i]],
  ["plan", [/\b(plan|planning|roadmap|strategy|steps|workflow)\b/i, /\bhow should (i|we)\b/i]],
  ["act", [/\b(send|post|publish|buy|pay|delete|change|update|book|schedule|execute|run|deploy)\b/i]],
  ["learn", [/\b(learn|teach|study|lesson|practice|explain to me)\b/i]],
  ["discover", [/\b(find|discover|recommend|show me|where can i)\b/i]],
  ["create", [/\b(create|write|draft|generate|make|build)\b/i]],
  ["analyze", [/\b(analy[sz]e|compare|why|explain|difference|evaluate|review)\b/i]],
];

// Task shape. A request to DESIGN, WRITE, PLAN or EVALUATE something is not a request to verify
// facts about the outside world, even when its topic mentions evidence, sources, verification,
// "now" or "current" (e.g. "design a research agent that verifies sources"). Treating those
// words as retrieval triggers sent such requests to web research and then to an evidence refusal.
// Genuine factual questions (news, public entities, "verify this claim") are unaffected.
// Strong artifacts are unmistakably technical deliverables. Weak nouns ("agent", "framework", "service") are also
// ordinary words in factual requests ("summarise the framework agreement"), so they only count with an engineering verb.
const CRAFT_VERB_ANY = /\b(?:design|architect|develop|build|create|write|draft|outline|sketch|propose|specify|define|implement|prototype|produce|prepare|generate|plan|map out|lay out)\b/i;
const CRAFT_VERB_ENGINEERING = /\b(?:design|architect|develop|build|implement|prototype|specify|define)\b/i;
const CRAFT_ARTIFACT_STRONG = /\b(?:architecture|architectures|pseudo-?code|algorithm|data model|schema|state machine|sequence diagram|api design|system design|design doc|blueprint|roadmap|implementation plan|migration plan|test plan|function|classes|module)\b/i;
const CRAFT_ARTIFACT_WEAK = /\b(?:protocol|specification|workflow|pipeline|framework|agents?|multi-?agent|orchestrat\w+|modules|services?|components?)\b/i;
// Facts about the outside world keep evidence required even when a craft word is present.
const WORLD_FACT_SIGNAL = /\b(?:today|yesterday|tonight|latest|breaking|news|this (?:week|month|year)|20[2-9]\d|19\d\d|signed|announced|election|president|prime minister|minister|government|parliament|ceo|stock price|share price|weather|war|ceasefire|sanctions?|court|verdict|according to)\b/i;
// "make/write/draft a plan ..." asks for a plan artifact. Bare "plan" is deliberately not a craft noun: it would also
// match factual questions such as "what is the latest plan from the government?", which must keep requiring evidence.
const PLAN_REQUEST = /\b(?:make|create|write|draft|build|develop|prepare|produce|give me|come up with)\s+(?:me\s+)?(?:an?|the)\s+(?:[\w-]+\s+){0,2}plan\b/i;
// A live-world factual question that merely contains a craft word, e.g. "build a timeline of today's news".
const EXPLICIT_LIVE_FACT = /\b(?:news|trending|what(?:'s| is) (?:happening|going on)|breaking)\b/i;
const SELF_SUBJECT = /\b(?:your own|yourself|your (?:answers?|responses?|outputs?|limitations?|weaknesses|accuracy|quality|mistakes|errors|capabilit(?:y|ies)|abilit(?:y|ies))|you (?:can(?:not|'t)?|could(?:n't| not)|are not|aren't|have not|haven't|don't|do not|got wrong))\b/i;
const SELF_EVAL_VERB = /\b(?:evaluate|assess|critique|critically|review|audit|grade|rate|reflect|self[- ]?evaluat\w*|self[- ]?assess\w*|be honest|honestly|tell me what you)\b/i;

/** True when the request asks Fresh AI to judge its own answers or abilities (no external fact-checking involved). */
export function isFreshSelfEvaluationRequest(text: string): boolean {
  return SELF_EVAL_VERB.test(text) && SELF_SUBJECT.test(text);
}
// A question about the world, or an instruction to cite or verify, is factual even if it mentions building something.
// "an agent that cites sources" describes the artifact, so only the imperative forms count.
const FACT_QUESTION_FORM = /^\s*(?:who|which|where|when|is|are|does|did|has|have|verify|fact[- ]?check)\b/i;
const PROOF_DEMAND = /(?:^|[.?!,;]\s*|\band\s+)(?:please\s+)?(?:cite|verify|fact[- ]?check)\b|\b(?:with|include|provide|add|give)\s+(?:me\s+)?(?:the\s+|your\s+|primary\s+)?(?:sources|citations|references)\b/i;
/** True when the request asks for a designed/written technical artifact rather than a fact about the world. */
export function isFreshCraftRequest(text: string): boolean {
  const craftShape = (CRAFT_VERB_ANY.test(text) && CRAFT_ARTIFACT_STRONG.test(text))
    || (CRAFT_VERB_ENGINEERING.test(text) && CRAFT_ARTIFACT_WEAK.test(text))
    || PLAN_REQUEST.test(text);
  return craftShape && !FACT_QUESTION_FORM.test(text) && !PROOF_DEMAND.test(text) && !WORLD_FACT_SIGNAL.test(text) && !EXPLICIT_LIVE_FACT.test(text) && !PUBLIC_ENTITY_QUESTION.test(text.trim());
}
const PUBLIC_ENTITY_QUESTION = /^\s*(?:who|what|when|where|why|how)\s+(?:is|was|are|were|did|does|do|has|have)\s+(?!you\b|your\b|fresh ai\b|fresh\b)[A-Z][A-Za-z0-9.-]*(?:\s+[A-Z][A-Za-z0-9.-]*)*/i;

function lastUserTurn(conversation: FreshConversationTurn[]): string {
  return [...conversation].reverse().find(turn => turn.role === "user")?.content ?? "";
}

function resolveFollowUp(input: string, conversation: FreshConversationTurn[]): { text: string; dependency: "none" | "conversation" } {
  const previous = lastUserTurn(conversation);
  const followUp = /^(and|also|then|what about|how about|why|what if|that|this|it|they|them|yes|no|okay|ok|continue|go on|do it|make it|fix it|change it)\b/i.test(input.trim());
  if (followUp && previous) return { text: `${previous}\nFollow-up: ${input.trim()}`, dependency: "conversation" };
  return { text: input.trim(), dependency: "none" };
}

function scoreIntent(text: string): FreshIntent {
  const scores = new Map<FreshIntent, number>(INTENTS.map(intent => [intent, 0]));
  for (const [intent, rules] of patterns) for (const rule of rules) if (rule.test(text)) scores.set(intent, (scores.get(intent) ?? 0) + 1);
  if (/^\s*(hi|hello|hey|hiya|yo|good morning|good afternoon|good evening)\b/i.test(text)) scores.set("chat", 100);
  if (/\bwhat (can|do) you do\b|\bwhat(?:'s| is) your (ability|capabilit(?:y|ies))\b|\byour (abilities|capabilities)\b/i.test(text)) return "answer";
  // Strong task-shape signals outrank incidental words such as "evidence".
  if (/\b(?:roadmap|implementation plan|strategy|blueprint)\b/i.test(text) && /\b(?:develop|design|create|build|produce|prepare)\b/i.test(text)) return "plan";
  if (/\b(?:critically evaluate|self[- ]?evaluation|evaluate your own|assess your own)\b/i.test(text) || isFreshSelfEvaluationRequest(text)) return "analyze";
  if (/\b(?:engineering agent|software agent|autonomous engineering|inspect repositories|regression tests)\b/i.test(text) && /\b(?:design|build|implement|create)\b/i.test(text)) return "design";
  if (isFreshCraftRequest(text)) {
    // Roadmaps and plans are plans; explicit design/architecture work is design; otherwise code-shaped artifacts are code.
    if (PLAN_REQUEST.test(text) || /\b(?:roadmap|implementation plan|migration plan|test plan|workflow)\b/i.test(text)) return "plan";
    if (/\b(?:design|architect|architecture|blueprint|system design|protocol)\b/i.test(text)) return "design";
    if (/\b(?:pseudo-?code|algorithm|function|classes|module|modules|services?|components?|schema|data model|api design)\b/i.test(text)) return "code";
    return "design";
  }
  let best: FreshIntent = "answer";
  let bestScore = 0;
  for (const intent of INTENTS) {
    const score = scores.get(intent) ?? 0;
    if (score > bestScore) { best = intent; bestScore = score; }
  }
  return best;
}

function entities(text: string): string[] {
  return [...new Set((text.match(/\b[A-Z][A-Za-z0-9_-]{2,}(?:\s+[A-Z][A-Za-z0-9_-]{2,})*/g) ?? []).slice(0, 12))];
}

function constraints(text: string): string[] {
  const value = text.toLowerCase();
  const result: string[] = [];
  if (/\b(brief|short|quick|concise)\b/.test(value)) result.push("be concise");
  if (/\b(step[- ]by[- ]step|steps)\b/.test(value)) result.push("show steps");
  if (/\b(beginner|simple|easy|eli5)\b/.test(value)) result.push("use accessible language");
  if (/\b(detailed|deep|comprehensive|thorough)\b/.test(value)) result.push("be comprehensive");
  if (/\b(no|without) (api|external|vendor)\b/.test(value)) result.push("do not depend on an external provider");
  return result;
}

export function understandFreshGoal(input: string, conversation: FreshConversationTurn[] = [], forcedIntent?: FreshIntent): FreshGoalInterpretation {
  const raw = input.trim();
  const resolved = resolveFollowUp(raw, conversation);
  const text = resolved.text;
  const value = text.toLowerCase();
  const conversational = /^(hi|hello|hey|hiya|yo|good morning|good afternoon|good evening|let'?s chat|talk to me|what'?s up|how are you|are you there)[.!?\s]*$/i.test(raw);
  const intent = forcedIntent ?? (conversational ? "chat" : scoreIntent(text));
  const needsAction = intent === "act";
  const publicEntityQuestion = /^\s*(?:who|what|when|where|why|how)\s+(?:is|was|are|were|did|does|do|has|have)\s+(?!you\b|your\b|fresh ai\b|fresh\b)[A-Z][A-Za-z0-9.-]*(?:\s+[A-Z][A-Za-z0-9.-]*)*/i.test(raw);
  const taskShapeSuppressesEvidence = forcedIntent !== "research" && (isFreshCraftRequest(raw) || isFreshSelfEvaluationRequest(raw));
  const needsEvidence = !taskShapeSuppressesEvidence && (intent === "research" || publicEntityQuestion || /\b(latest|today|now|current|recent|source|sources|evidence|verify|fact[- ]?check|according to|citation|cite|proof|news|trending|happening|going on|worldwide|global|across the world|right now)\b/i.test(value));
  const directSelfQuestion = /\b(who are you|what are you|what can you do|what is your ability|what are your abilities|what are your capabilities)\b/i.test(raw);
  const creativeArtifactRequest = /\b(write|write me|compose|create|make)\b/i.test(raw) && /\b(song|lyrics|poem|story|letter|email|message|script)\b/i.test(raw);
  const abstractReflectiveQuestion = /\b(understand|understanding|consciousness|meaning|know|knowledge)\b/i.test(raw) && /\b(you|your|mind|understand|understanding)\b/i.test(raw);

  const outputMode: FreshGoalInterpretation["outputMode"] = intent === "chat" ? "conversation" : intent === "research" ? "research" : intent === "create" ? "creation" : intent === "code" ? "code" : intent === "plan" ? "plan" : intent === "act" ? "action" : "answer";
  const objective = conversational ? "Have a natural conversation with the user." : raw;
  let desiredOutcome = "Directly satisfy the user's request.";
  if (needsAction) desiredOutcome = "Complete the requested action safely, or explain the approval/tool boundary.";
  else if (intent === "research") desiredOutcome = "Retrieve current or authoritative evidence when needed, synthesize it, and preserve uncertainty and provenance.";
  else if (intent === "create") desiredOutcome = creativeArtifactRequest ? "Produce the actual requested creative artifact, not instructions or a placeholder." : "Produce the requested artifact or draft.";
  else if (directSelfQuestion) desiredOutcome = "Answer directly in first person using verified Fresh AI runtime status; distinguish available features from incomplete or untrained capabilities.";
  else if (abstractReflectiveQuestion) desiredOutcome = "Engage with the actual idea, explain its meaning and tensions, and give a thoughtful, specific response rather than a generic instruction.";
  else if (intent === "code") desiredOutcome = "Provide or implement a correct technical solution.";
  else if (intent === "plan") desiredOutcome = "Turn the goal into clear, executable steps.";
  else if (intent === "chat") desiredOutcome = "Reply naturally and helpfully without forcing a workflow.";
  return {
    intent,
    objective,
    desiredOutcome,
    outputMode,
    needsEvidence,
    needsAction,
    needsClarification: !conversational && raw.length < 4,
    constraints: constraints(raw),
    entities: entities(raw),
    contextDependency: resolved.dependency,
  };
}
