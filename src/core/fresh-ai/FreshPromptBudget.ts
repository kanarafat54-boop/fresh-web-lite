/**
 * Builds a bounded Fresh AI prompt while preserving the complete user request.
 * Context sections are included whole and in priority order; lower-priority
 * sections are omitted when the remaining character budget cannot fit them.
 */
export function buildFreshBudgetedPrompt(
  contextSections: string[],
  input: string,
  maxCharacters = 12000,
): string {
  const requestSection = "User request:\n" + input;
  const answerSection = "Answer:";
  const separator = "\n\n";
  const requiredCharacters = requestSection.length + separator.length + answerSection.length;
  const contextBudget = Math.max(0, maxCharacters - requiredCharacters - separator.length);
  const selected: string[] = [];
  let used = 0;

  for (const section of contextSections) {
    if (typeof section !== "string" || !section) continue;
    const additional = section.length + (selected.length ? separator.length : 0);
    if (used + additional > contextBudget) break;
    selected.push(section);
    used += additional;
  }

  const context = selected.join(separator);
  return context
    ? [context, requestSection, answerSection].join(separator)
    : [requestSection, answerSection].join(separator);
}
