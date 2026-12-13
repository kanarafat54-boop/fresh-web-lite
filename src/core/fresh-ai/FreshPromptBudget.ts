/**
 * Selects whole prompt sections under a transport-size budget. The serving
 * process applies a second, exact tokenizer-based budget before inference.
 */
export type FreshPromptSections = {
  required: string[];
  optional: string[];
  userRequest: string;
};

export function selectFreshBudgetedSections(
  requiredSections: string[],
  optionalSections: string[],
  input: string,
  maxCharacters = 12000,
): FreshPromptSections {
  if (input.length > 4000) throw new RangeError("Fresh AI request must not exceed 4,000 characters");
  const required = requiredSections.filter((section) => typeof section === "string" && section.length > 0);
  const selectedOptional: string[] = [];
  const render = (optional: string[]) => {
    const context = [...required, ...optional].join("\n\n");
    return context
      ? [context, "User request:\n" + input, "Answer:"].join("\n\n")
      : ["User request:\n" + input, "Answer:"].join("\n\n");
  };
  for (const section of optionalSections) {
    if (typeof section !== "string" || !section) continue;
    if (render([...selectedOptional, section]).length > maxCharacters) break;
    selectedOptional.push(section);
  }
  return { required, optional: selectedOptional, userRequest: input };
}

export function buildFreshBudgetedPrompt(
  requiredSections: string[],
  optionalSections: string[],
  input: string,
  maxCharacters = 12000,
): string {
  const selected = selectFreshBudgetedSections(requiredSections, optionalSections, input, maxCharacters);
  const context = [...selected.required, ...selected.optional].join("\n\n");
  const tail = ["User request:\n" + selected.userRequest, "Answer:"];
  return context ? [...[context], ...tail].join("\n\n") : tail.join("\n\n");
}
