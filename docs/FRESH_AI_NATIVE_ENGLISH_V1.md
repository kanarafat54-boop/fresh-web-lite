# Fresh Native English & Language Intelligence v1

## Scope
This phase adds bounded deterministic English processing before Fresh AI's existing research/reasoning pipeline. It does not replace broad language understanding and does not claim complete grammar coverage.

## Implemented
- English cardinal number normalization for supported number words from zero through 999,999.
- Explicit arithmetic word-problem patterns for plus, minus, multiplication and division.
- A narrow set of high-confidence subject/verb agreement suggestions, only when the user explicitly asks for grammar review.
- Unsupported or ambiguous text falls through unchanged to the existing Fresh AI path.

## Trust and safety
- No silent rewriting of user-authored text.
- No general-language intent inferred from number words alone.
- Only explicitly matched arithmetic structures become verified computation.
- Computation is delegated to FreshDeterministicMath, preserving exact rational arithmetic and its bounded parser.
- This is not a full grammar checker, dictionary, semantic parser, or replacement for Fresh Unified model inference.

## Validation
Run `npm run test:fresh-native-english` and `npm run test:fresh-deterministic-math`.
