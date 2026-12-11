/**
 * Builds a bounded Fresh AI prompt while preserving mandatory instructions and
 * the complete user request. Optional context sections are included whole and
 * in priority order; lower-priority sections are omitted when they do not fit.
 */
export function buildFreshBudgetedPrompt(
  requiredSections: string[],
  optionalSections: string[],
  input: string,
  maxCharacters = 12000,
): string {
  if (input.length > 4000) throw new RangeError("Fresh AI request must not exceed 4,000 characters");
  const requestSection = "User request:\n" + input;
  const answerSection = "Answer:";
  const separator = "\n\n";
  const assemble = (sections: string[]) => {
    const context = sections.filter((section) => typeof section === "string" && section.length > 0).join(separator);
    return context
      ? [context, requestSection, answerSection].join(separator)
      : [requestSection, answerSection].join(separator);
  };

  const selected = requiredSections.filter((section) => typeof section === "string" && section.length > 0);
  let prompt = assemble(selected);
  for (const section of optionalSections) {
    if (typeof section !== "string" || !section) continue;
    const candidate = assemble([...selected, section]);
    if (candidate.length > maxCharacters) break;
    selected.push(section);
    prompt = candidate;
  }
  return prompt;
}
