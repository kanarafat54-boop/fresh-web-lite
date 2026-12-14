/**
 * Conservative explicit-intent gate for procedural dimensional artifacts.
 *
 * A dimension keyword is context, not authorization. Native rendering requires
 * an affirmative creation request with an artifact in the same clause, or a
 * narrowly recognized Create-mode shorthand.
 */
import { detectFreshNativeDimension } from "./FreshNativeDimensionalEngines.js";

const CREATION_REQUEST = /(?:^|[,;]\s*|\bbut\s+|\band\s+|\bthen\s+)\s*(?:please\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b|^\s*(?:can|could|would)\s+you\s+(?:please\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b|^\s*(?:i want|i need|i'd like)\s+(?:you to\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b/i;
const EXPLANATORY_REQUEST = /^\s*(?:explain|describe|discuss|compare|analy[sz]e|review|debug|test|check|tell me about|what|why|how|research|find|search|summari[sz]e|define)\b/i;
const NEGATED_ARTIFACT_REQUEST = /\b(?:do not|don't|dont|never|stop|avoid|not|no)\b[\s\S]{0,100}\b(?:create|generat\w*|draw|render|make|build|produce|design|sculpt|2d|3d|sphere|pyramid|object|mesh|diagram|visuali[sz]ation|image)\b|\b(?:create|generate|draw|render|make|build|produce|design|sculpt)\b[\s\S]{0,80}\b(?:do not|don't|dont|not|never)\s+(?:create|generate|draw|render|make|build|produce|design|sculpt|it|this|that|anything)\b|\bwithout\s+(?:creating|generating|drawing|rendering|making|building|producing|designing|sculpting)\b/i;
const INHERITED_ARTIFACT_REFERENCE = /\b(?:another one|one like it|same (?:shape|object|model|diagram)|like (?:it|that)|that (?:shape|object|model|diagram)|similar (?:one|shape|object))\b/i;
const PRIOR_ARTIFACT_CONTEXT = /\b(?:sphere|pyramid|cube|cuboid|cone|cylinder|torus|ring|mesh|object|diagram|network|flowchart|chart|graph|scene|model|logo|icon|illustration|drawing|poster)\b/i;
const CREATE_MODE_SHORTHAND = /^(?:(?:please|a|an|the|red|blue|green|purple|pale|light|dark|large|small|simple|detailed|wireframe|solid|low-poly|high-poly)\s+)*(?:2d|3d)\s+(?:sphere|pyramid|cube|cuboid|cone|cylinder|torus|mesh|object|diagram|network|flowchart|chart|graph|scene|model|logo|icon|illustration)(?:\s+with\s+[\w-]+){0,2}$/i;

export function shouldGenerateFreshNativeArtifact(input: string, mode?: string): boolean {
  const normalizedMode = typeof mode === "string" ? mode.trim().toLowerCase() : "";
  const sentences = input.split(/[\n.!?;]+/).map((part) => part.trim()).filter(Boolean);
  return sentences.some((sentence) => {
    const sentenceHasDimension = Boolean(detectFreshNativeDimension(sentence));
    if (!sentenceHasDimension) return false;

    // Split only at clause boundaries or conjunctions introducing a new creation verb.
    // Do not split ordinary shape lists such as "a sphere and a cube".
    const clauses = sentence
      .split(/,(?!\s*(?:and|or)\b)|\bbut\s+(?=(?:please\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b)|\bthen\s+(?=(?:please\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b)|\band\s+(?=(?:please\s+)?(?:create|generate|draw|render|make|build|produce|design|sculpt)\b)/i)
      .map((part) => part.trim())
      .filter(Boolean);

    return clauses.some((clause, index) => {
      const hasOwnDimension = Boolean(detectFreshNativeDimension(clause));
      const previousClause = index > 0 ? clauses[index - 1] : "";
      const referencesPriorArtifact =
        index > 0 &&
        PRIOR_ARTIFACT_CONTEXT.test(previousClause) &&
        INHERITED_ARTIFACT_REFERENCE.test(clause);
      const hasDimension = hasOwnDimension || referencesPriorArtifact;
      if (!hasDimension) return false;
      if (EXPLANATORY_REQUEST.test(clause) || NEGATED_ARTIFACT_REQUEST.test(clause)) return false;
      if (CREATION_REQUEST.test(clause)) return true;
      return normalizedMode === "create" && CREATE_MODE_SHORTHAND.test(clause);
    });
  });
}
