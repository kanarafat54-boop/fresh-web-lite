/**
 * Fresh Native English v1.
 *
 * A deliberately bounded deterministic language layer:
 * - normalizes English cardinal numbers (0..999,999) in supported phrases;
 * - extracts explicit arithmetic word problems;
 * - offers narrow grammar suggestions only for high-confidence agreement errors.
 *
 * It is not a general language model or a complete grammar checker. Unrecognized
 * wording is returned to the ordinary Fresh AI reasoning path unchanged.
 */
export type FreshEnglishMathIntent = { kind: "word-problem"; original: string; normalizedExpression: string; operation: "addition" | "subtraction" | "multiplication" | "division" };
export type FreshGrammarSuggestion = { original: string; suggestion: string; rule: "subject-verb-agreement" };
export type FreshEnglishAnalysis =
  | { kind: "word-problem"; intent: FreshEnglishMathIntent }
  | { kind: "grammar"; suggestions: FreshGrammarSuggestion[] }
  | { kind: "normalized"; original: string; normalized: string };

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NUMBER_WORD = /^(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|and|-)$/i;

function parseNumberWords(words: string[]): number | null {
  if (!words.length || words.some(word => word !== " " && word !== "-" && !NUMBER_WORD.test(word))) return null;
  let total = 0, group = 0, lastWasAnd = false, sawNumber = false;
  for (const raw of words) {
    const word = raw.toLowerCase();
    if (word === "-" || word === " ") continue;
    if (word === "and") {
      if (!sawNumber || lastWasAnd) return null;
      lastWasAnd = true;
      continue;
    }
    lastWasAnd = false;
    if (word in SMALL) { group += SMALL[word]; sawNumber = true; }
    else if (word in TENS) { group += TENS[word]; sawNumber = true; }
    else if (word === "hundred") { if (group < 1 || group > 9) return null; group *= 100; sawNumber = true; }
    else if (word === "thousand") { if (group < 1 || group > 999) return null; total += group * 1000; group = 0; sawNumber = true; }
    else return null;
    if (total + group > 999999) return null;
  }
  return sawNumber && !lastWasAnd ? total + group : null;
}

/** Converts only complete recognized number-word spans, leaving surrounding prose intact. */
export function normalizeFreshEnglishNumbers(input: string): string {
  if (input.length > 1000) return input;
  const tokens = input.match(/[A-Za-z]+|\d+(?:\.\d+)?|[^A-Za-z\d]+/g) ?? [];
  const output: string[] = [];
  for (let i = 0; i < tokens.length;) {
    if (!/^[A-Za-z]+$/.test(tokens[i]) || !NUMBER_WORD.test(tokens[i])) { output.push(tokens[i++]); continue; }
    let bestEnd = i, bestValue: number | null = null, j = i;
    const candidate: string[] = [];
    while (j < tokens.length && /^[A-Za-z]+$/.test(tokens[j]) && NUMBER_WORD.test(tokens[j])) {
      candidate.push(tokens[j]);
      const value = parseNumberWords(candidate);
      if (value !== null) { bestEnd = j + 1; bestValue = value; }
      j++;
      if (j < tokens.length && /^[-\s]+$/.test(tokens[j]) && j + 1 < tokens.length && /^[A-Za-z]+$/.test(tokens[j + 1])) {
        candidate.push("-");
        j++;
      } else if (j < tokens.length && /^\s+$/.test(tokens[j]) && j + 1 < tokens.length && /^[A-Za-z]+$/.test(tokens[j + 1]) && NUMBER_WORD.test(tokens[j + 1])) {
        candidate.push(" ");
        j++;
      } else break;
    }
    if (bestValue === null) output.push(tokens[i++]);
    else { output.push(String(bestValue)); i = bestEnd; }
  }
  return output.join("");
}

function operationExpression(input: string): FreshEnglishMathIntent | null {
  const normalized = normalizeFreshEnglishNumbers(input.toLowerCase());
  const expressionMatch = normalized.match(/^\s*(?:(?:what(?:\s+is)?|calculate|compute|how much is)\s+)?([\d\s.+\-*/%^()÷×√]+?)[?.!]*\s*$/i);
  const candidate = expressionMatch?.[1]?.replace(/\s+/g, "") ?? "";
  if (candidate && /\d/.test(candidate) && /[+*/%^÷×√]/.test(candidate)) {
    const operation: FreshEnglishMathIntent["operation"] = /[÷/]/.test(candidate) ? "division" : /[+]/.test(candidate) ? "addition" : /[-]/.test(candidate) ? "subtraction" : "multiplication";
    return { kind: "word-problem", original: input, normalizedExpression: candidate, operation };
  }
  const symbolic = normalized.match(/\b(?:what is|what's|calculate|compute|how much is)\s+(-?\d+(?:\.\d+)?)\s*([+*/-])\s*(-?\d+(?:\.\d+)?)\s*[?.!]*$/i);
  if (symbolic) {
    const operation: Record<string, FreshEnglishMathIntent["operation"]> = {
      "+": "addition",
      "-": "subtraction",
      "*": "multiplication",
      "/": "division",
    };
    return {
      kind: "word-problem",
      original: input,
      normalizedExpression: symbolic[1] + symbolic[2] + symbolic[3],
      operation: operation[symbolic[2]],
    };
  }
  const patterns: Array<{ regex: RegExp; operator: string; operation: FreshEnglishMathIntent["operation"] }> = [
    { regex: /\b(?:what is|what's|calculate|compute|how much is)\s+(-?\d+(?:\.\d+)?)\s+(?:plus|added to|add)\s+(-?\d+(?:\.\d+)?)/i, operator: "+", operation: "addition" },
    { regex: /\b(?:what is|what's|calculate|compute|how much is)\s+(-?\d+(?:\.\d+)?)\s+(?:minus|subtract(?:ed)? by)\s+(-?\d+(?:\.\d+)?)/i, operator: "-", operation: "subtraction" },
    { regex: /\b(?:what is|what's|calculate|compute|how much is)\s+(-?\d+(?:\.\d+)?)\s+(?:times|multiplied by|multiply by)\s+(-?\d+(?:\.\d+)?)/i, operator: "*", operation: "multiplication" },
    { regex: /\b(?:what is|what's|calculate|compute|how much is)\s+(-?\d+(?:\.\d+)?)\s+(?:divided by|over)\s+(-?\d+(?:\.\d+)?)/i, operator: "/", operation: "division" },
  ];
  for (const pattern of patterns) {
    const match = normalized.match(pattern.regex);
    if (match) return { kind: "word-problem", original: input, normalizedExpression: match[1] + pattern.operator + match[2], operation: pattern.operation };
  }
  // Countable "start with X and get/add Y more" problems; avoid guessing units or context.
  const count = normalized.match(/\b(?:if\s+)?(?:i|we|you)\s+(?:have|had|start with)\s+(\d+(?:\.\d+)?)\s+(?:\w+\s+){0,3}(?:and|then)\s+(?:get|receive|add|find)\s+(\d+(?:\.\d+)?)\s+more\b[\s\S]{0,100}\b(?:how many|how much|total)\b/i);
  if (count) return { kind: "word-problem", original: input, normalizedExpression: count[1] + "+" + count[2], operation: "addition" };
  return null;
}

const GRAMMAR_RULES: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\bI is\b/gi, replacement: "I am" },
  { pattern: /\b(he|she|it) are\b/gi, replacement: "$1 is" },
  { pattern: /\b(they|we|you) is\b/gi, replacement: "$1 are" },
  { pattern: /\b(he|she|it) have\b/gi, replacement: "$1 has" },
  { pattern: /\b(he|she|it) do\b/gi, replacement: "$1 does" },
];
export function checkFreshEnglishGrammar(input: string): FreshGrammarSuggestion[] {
  if (input.length > 2000) return [];
  const suggestions: FreshGrammarSuggestion[] = [];
  for (const rule of GRAMMAR_RULES) {
    const corrected = input.replace(rule.pattern, rule.replacement);
    if (corrected !== input) suggestions.push({ original: input, suggestion: corrected, rule: "subject-verb-agreement" });
  }
  return suggestions.slice(0, 5);
}

export function analyzeFreshEnglish(input: string): FreshEnglishAnalysis | null {
  const source = input.trim();
  if (!source || source.length > 2000) return null;
  const math = operationExpression(source);
  if (math) return { kind: "word-problem", intent: math };
  if (/\b(?:check|correct|review|improve)\s+(?:my\s+)?(?:english|grammar|sentence|writing)\b/i.test(source)) {
    const target = source.replace(/^.*?\b(?:english|grammar|sentence|writing)\s*[:,-]?\s*/i, "").trim();
    const suggestions = checkFreshEnglishGrammar(target);
    return { kind: "grammar", suggestions };
  }
  const normalized = normalizeFreshEnglishNumbers(source);
  if (normalized !== source) return { kind: "normalized", original: source, normalized };
  return null;
}
