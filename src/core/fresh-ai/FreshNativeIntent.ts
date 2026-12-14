/**
 * Explicit-intent gate for procedural dimensional artifacts.
 *
 * Keyword detection alone is not intent: users mention shapes while discussing,
 * rejecting, explaining, or debugging them. Only an affirmative creation request
 * (or the dedicated Create mode) may short-circuit normal conversation inference.
 */
import { detectFreshNativeDimension } from "./FreshNativeDimensionalEngines.js";

const CREATION_REQUEST = /(?:^|[,;]\s*|\bbut\s+|\band\s+|\bthen\s+)\s*(?:please\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b|^\s*(?:can|could|would)\s+you\s+(?:please\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b|^\s*(?:i want|i need|i'd like)\s+(?:you to\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b/i;
const EXPLANATORY_REQUEST = /^\s*(?:explain|describe|discuss|compare|analy[sz]e|review|debug|test|check|tell me about|what|why|how|research|find|search|summari[sz]e|define)\b/i;
const NEGATED_ARTIFACT_REQUEST = /\b(?:do not|don't|dont|never|stop|avoid|not|no)\b[\s\S]{0,100}\b(?:create|generat\w*|draw|render|make|build|produce|design|sculpt|3d|2d|sphere|pyramid|object|mesh|diagram|visuali[sz]ation|image)\b|\b(?:create|generate|draw|render|make|build|produce|design|sculpt)\b[\s\S]{0,80}\b(?:do not|don't|dont|not|never)\s+(?:create|generate|draw|render|make|build|produce|design|sculpt|it|this|that|anything)\b|\bwithout\s+(?:creating|generating|drawing|rendering|making|building|producing|designing|sculpting)\b/i;

export function shouldGenerateFreshNativeArtifact(input: string, mode?: string): boolean {
  const normalizedMode = typeof mode === "string" ? mode.trim().toLowerCase() : "";
  const sentences = input.split(/[\n.!?;]+/).map((part) => part.trim()).filter(Boolean);
  return sentences.some((sentence) => {
    if (!detectFreshNativeDimension(sentence)) return false;
    if ((EXPLANATORY_REQUEST.test(sentence) && !CREATION_REQUEST.test(sentence)) || NEGATED_ARTIFACT_REQUEST.test(sentence)) return false;
    if (normalizedMode === "create") return true;
    return CREATION_REQUEST.test(sentence);
  });
}
