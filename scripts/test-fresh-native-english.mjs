import assert from "node:assert/strict";
import { analyzeFreshEnglish, normalizeFreshEnglishNumbers, checkFreshEnglishGrammar } from "../src/core/fresh-ai/FreshNativeEnglish.ts";
import { understandFreshGoal } from "../src/core/fresh-ai/FreshGoalUnderstanding.ts";

assert.equal(normalizeFreshEnglishNumbers("I have twenty-one books"), "I have 21 books");
assert.equal(normalizeFreshEnglishNumbers("one hundred and five"), "105");
assert.equal(normalizeFreshEnglishNumbers("two thousand three hundred"), "2300");
assert.equal(normalizeFreshEnglishNumbers("There are five apples"), "There are 5 apples");
assert.equal(normalizeFreshEnglishNumbers("apples and oranges"), "apples and oranges", "a standalone conjunction is not a number");
assert.equal(normalizeFreshEnglishNumbers("five and"), "5 and", "a trailing conjunction must not be converted to zero");

const symbolicPlus = analyzeFreshEnglish("What is 2 + 3?");
assert.equal(symbolicPlus?.kind, "word-problem");
if (symbolicPlus?.kind === "word-problem") assert.equal(symbolicPlus.intent.normalizedExpression, "2+3");

const symbolicMinus = analyzeFreshEnglish("What is 9 - 4?");
assert.equal(symbolicMinus?.kind, "word-problem");
if (symbolicMinus?.kind === "word-problem") assert.equal(symbolicMinus.intent.normalizedExpression, "9-4");

const symbolicMultiply = analyzeFreshEnglish("Calculate 7 * 6.");
assert.equal(symbolicMultiply?.kind, "word-problem");
if (symbolicMultiply?.kind === "word-problem") assert.equal(symbolicMultiply.intent.normalizedExpression, "7*6");

const symbolicDivision = analyzeFreshEnglish("Compute 8 / 2?");
assert.equal(symbolicDivision?.kind, "word-problem");
if (symbolicDivision?.kind === "word-problem") assert.equal(symbolicDivision.intent.normalizedExpression, "8/2");

const radical = analyzeFreshEnglish("what 10 √ 2");
assert.equal(radical?.kind, "word-problem");
if (radical?.kind === "word-problem") assert.equal(radical.intent.normalizedExpression, "10 √ 2");

const percentageDivision = analyzeFreshEnglish("what is 10% ÷ 3");
assert.equal(percentageDivision?.kind, "word-problem");
if (percentageDivision?.kind === "word-problem") assert.equal(percentageDivision.intent.normalizedExpression, "10% ÷ 3");

const paymentApiQuestion = understandFreshGoal(
  "Suppose a payment API times out after processing a payment. How should an application prevent charging the customer twice?",
);
assert.equal(paymentApiQuestion.intent, "answer", "a conceptual payment API question is not automatically a coding request");

const paymentApiImplementation = understandFreshGoal("Write code for an idempotent payment API client.");
assert.equal(paymentApiImplementation.intent, "code", "an explicit API implementation request remains a coding request");

const wordSymbolic = analyzeFreshEnglish("What is twelve + eight?");
assert.equal(wordSymbolic?.kind, "word-problem");
if (wordSymbolic?.kind === "word-problem") assert.equal(wordSymbolic.intent.normalizedExpression, "12+8");

const plus = analyzeFreshEnglish("What is twelve plus eight?");
assert.equal(plus?.kind, "word-problem");
if (plus?.kind === "word-problem") assert.equal(plus.intent.normalizedExpression, "12+8");

const minus = analyzeFreshEnglish("Calculate forty minus fifteen");
assert.equal(minus?.kind, "word-problem");
if (minus?.kind === "word-problem") assert.equal(minus.intent.normalizedExpression, "40-15");

const multiply = analyzeFreshEnglish("What is seven times six?");
assert.equal(multiply?.kind, "word-problem");
if (multiply?.kind === "word-problem") assert.equal(multiply.intent.normalizedExpression, "7*6");

const division = analyzeFreshEnglish("What is eighty divided by ten?");
assert.equal(division?.kind, "word-problem");
if (division?.kind === "word-problem") assert.equal(division.intent.normalizedExpression, "80/10");

const story = analyzeFreshEnglish("I have five apples and get three more. How many apples do I have?");
assert.equal(story?.kind, "word-problem");
if (story?.kind === "word-problem") assert.equal(story.intent.normalizedExpression, "5+3");

const grammar = analyzeFreshEnglish("Check my grammar: I is ready.");
assert.equal(grammar?.kind, "grammar");
if (grammar?.kind === "grammar") assert.equal(grammar.suggestions[0]?.suggestion, "I am ready.");

assert.equal(checkFreshEnglishGrammar("The weather is nice.").length, 0);
const nonMathStory = analyzeFreshEnglish("Can you tell me a story about five dragons?");
assert.notEqual(nonMathStory?.kind, "word-problem", "a number mention in a story must not be treated as arithmetic");
assert.ok(nonMathStory === null || nonMathStory.kind === "normalized", "non-math text may be normalized without becoming a math task");
assert.equal(analyzeFreshEnglish("What is the capital of Uganda?"), null);
console.log("Fresh Native English v1: all checks passed.");
