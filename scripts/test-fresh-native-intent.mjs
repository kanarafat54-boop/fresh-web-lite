import assert from "node:assert/strict";
import { shouldGenerateFreshNativeArtifact } from "../src/core/fresh-ai/FreshNativeIntent.ts";

const cases = [
  { name: "negative text-only instruction mentioning 3D objects", input: "Do not generate images, 3D objects, diagrams, or visualizations.", mode: "chat", expected: false },
  { name: "negative request with explicit create verb", input: "Please do not create a 3D sphere.", mode: "chat", expected: false },
  { name: "text-only diagnostic prompt", input: "Reply with exactly these four words: FRESH AI TEXT TEST PASSED. Do not generate images, 3D objects, diagrams, or visualizations.", mode: "chat", expected: false },
  { name: "discussion of a 3D object", input: "Tell me about a 3D sphere.", mode: "chat", expected: false },
  { name: "explanation of how to create a 3D object", input: "Explain how to create a 3D sphere.", mode: "chat", expected: false },
  { name: "diagnostic test mentioning a 3D engine", input: "Test whether the 3D engine is working.", mode: "chat", expected: false },
  { name: "multiline negative instruction", input: "Do not generate a 3D object.\nPlease answer in text only.", mode: "chat", expected: false },
  { name: "negative then affirmative request in separate sentences", input: "Please do not create a 3D sphere. By the way, can you create a 3D cube?", mode: "chat", expected: true },
  { name: "negative and affirmative coordinated creation clauses", input: "Do not create a 3D sphere and create a 3D cube instead.", mode: "chat", expected: true },
  { name: "negative then affirmative modal request", input: "Do not create a 3D sphere, but can you create a 3D cube?", mode: "chat", expected: true },
  { name: "negative and affirmative modal clauses", input: "Do not create a 3D sphere and could you create a 3D cube instead?", mode: "chat", expected: true },
  { name: "affirmative request inherits only explicit prior artifact reference", input: "I made a 3D sphere earlier, create another one like it.", mode: "chat", expected: true },
  { name: "unrelated creation request does not inherit dimension from discussion clause", input: "Let's discuss the 3D engine architecture, please create an overview.", mode: "chat", expected: false },
  { name: "engine discussion does not make a later vague reference a 3D artifact", input: "Let's discuss the 3D engine architecture, create another one like it.", mode: "chat", expected: false },
  { name: "compound request with affirmative creation after a discussion clause", input: "I need help understanding lighting, but create a 3D cube for me.", mode: "chat", expected: true },
  { name: "explanatory lead-in with explicit follow-up creation", input: "Check out this 3D sphere generator I made, create another one like it.", mode: "chat", expected: true },
  { name: "direct affirmative 3D request", input: "Create a 3D pyramid.", mode: "chat", expected: true },
  { name: "question-form affirmative 3D request", input: "Can you generate a 3D sphere?", mode: "chat", expected: true },
  { name: "affirmative 2D diagram request", input: "Draw a 2D diagram of a network.", mode: "chat", expected: true },
  { name: "Create mode shorthand", input: "3D sphere", mode: "create", expected: true },
  { name: "Create mode shorthand with attributes", input: "large blue 3D sphere", mode: "create", expected: true },
  { name: "Create mode permits simple named detail", input: "3D sphere with rings", mode: "create", expected: true },
  { name: "Create mode does not treat deployment prose as artifact shorthand", input: "3D sphere in production on cluster-01", mode: "create", expected: false },
  { name: "Create mode does not turn ordinary prose into creation", input: "The 3D sphere is interesting.", mode: "create", expected: false },
  { name: "Create mode still respects negation", input: "Do not generate a 3D sphere.", mode: "create", expected: false },
  { name: "Create mode still respects explanatory intent", input: "Explain a 3D sphere.", mode: "create", expected: false },
  { name: "Create mode respects a bare negative artifact mention", input: "No 3D sphere.", mode: "create", expected: false },
  { name: "external 3D model API constraint does not cancel native creation", input: "Create a 3D sphere without using an external 3D model API.", mode: "chat", expected: true },
  { name: "without generating the artifact is negative", input: "Create a 3D sphere without generating it.", mode: "create", expected: false },
  { name: "external model prohibition does not cancel requested artifact", input: "Create a 3D sphere without using an external model API.", mode: "chat", expected: true },
  { name: "negative clause does not block explicit positive clause", input: "Do not create a 3D sphere, but create a 2D diagram instead.", mode: "chat", expected: true },
  { name: "comma-separated negative shape list does not trigger generation", input: "Do not generate images, 3D objects, diagrams, or visualizations.", mode: "chat", expected: false },
  { name: "negative first clause does not permit implicit Create-mode shorthand after comma", input: "Do not generate a 3D sphere, just explain it.", mode: "create", expected: false },
];

for (const testCase of cases) {
  assert.equal(
    shouldGenerateFreshNativeArtifact(testCase.input, testCase.mode),
    testCase.expected,
    testCase.name,
  );
}
console.log(\`Fresh native artifact intent routing: \${cases.length}/\${cases.length} PASS\`);
