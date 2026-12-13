# Fresh AI independence roadmap

Principle: no outside AI model at runtime. Not Gemini, DeepSeek, OpenAI, Claude or any other.
Fresh AI reasons, remembers, retrieves, verifies and creates with Fresh-owned code and data.

## What is already independent (verified in code)
- Goal understanding (`FreshGoalUnderstanding`), kernel, reasoning and verification layers.
- 11 native dimensional engines (`FreshNativeDimensionalEngines`) and the native generation
  fabric, both asserted network-free and provider-independent by CI.
- Truth states, TRUEMODE gating, per-user memory, per-user sealed conversations.
- Knowledge: `fresh_ai_knowledge` (74 rows live: 16 hand-written + 58 generated from the
  master matrix) and `fresh_ai_training_examples` (138 live).
- `fresh-unified-1` is declared `providerIndependent: true`, `externalProviderRequired: false`,
  `weightsStatus: "training-required"`. That last field is the honest status.
- Deterministic arithmetic uses a constrained AST and exact rational arithmetic in
  `FreshDeterministicMath.ts`; the bounded English layer in `FreshNativeEnglish.ts`
  normalizes supported number words, extracts a small set of explicit arithmetic word
  problems, and offers narrow grammar suggestions. These capabilities do not require
  neural-weight training; unsupported language still falls through to the ordinary reasoning path.
- PR #335 adds native server-clock and validated time-zone context plus supplied conversation
  metadata. It does not establish general-purpose memory hydration or full temporal reasoning.

## Zero-training deterministic math and English doctrine

1. No model training is required for supported arithmetic, exact-rational calculations,
   supported English arithmetic word problems, or the bounded lexical/grammar rules that
   have deterministic implementations and tests.
2. Kernel-first execution: only clearly recognized supported intents should be resolved
   locally before web search. Ambiguous or unsupported requests must use the normal reasoning
   path; do not force them through a narrow parser.
3. Verification labels must match the work performed. Exact AST evaluation may emit
   `VERIFIED_COMPUTATION`; lexical lookup needs a distinct lexical-verification label.
4. Do not claim universal English understanding, zero hallucination, or 100% accuracy.
   Publish supported syntax, resource limits, test coverage, and known gaps.
5. The deterministic parser must not use `eval()`, `Function()`, or dynamic code execution.
   The existing Fresh deterministic math kernel follows a constrained AST design.

## What the v3 bundle changes
- Removes the Gemini interpret/answer code from `api/ai/ask.ts`. The endpoint can no longer
  send any text to an outside model, even if an environment variable is set by mistake.
- Grounds answers in Fresh's own knowledge on every request.
- Keeps `FRESH_ALLOW_EXTERNAL_ANSWER_PROVIDER` unset. CI still requires that opt-in string
  in the gateway, so leave the gateway guard in place and never set the variable.

## Remaining non-AI dependencies (decide per item)
- Tavily web search (`TAVILY_API_KEY`): a search data API, not an AI model. Keep for live
  facts, or replace later with a Fresh crawler and index.
- Supabase, Vercel, GitHub: infrastructure.
- Delete from Vercel: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `CLAUDE_API_KEY`.
- Inert placeholder connectors for openai, anthropic, google-gemini and meta-ai are
  registered in `src/features/ai/intelligence/registerConnectors.ts`. They make no calls.
  Remove them if you do not want those names shown in the UI.

## Stages
1. Knowledge-first assistant (this bundle). Accurate and honest, but not conversational.
2. Better retrieval with no outside AI: Postgres full-text search (`tsvector` + GIN index +
   `websearch_to_tsquery` ranking) on `fresh_ai_knowledge`. Then ingest every doc in `docs/`
   with a generator like `scripts/generate-fresh-knowledge-from-matrix.mjs`.
3. Learning loop: thumbs up/down in `fresh_ai_feedback` creates candidate knowledge and
   preference pairs; the current documented workflow still requires owner approval. The
   automated promotion policy is a target and is not live until code, schema, permissions,
   tests, monitoring, and rollback are verified.
4. Train `fresh-unified-1`: needs a large first-party or consented corpus with provenance,
   a tokenizer, and GPU time. A small model trained on Fresh data can answer Fresh questions
   fluently. General open-ended conversation at the level of major assistants needs billions
   of tokens and very large compute, which is not realistic soon. Plan for domain-level
   independence first.

## Autonomy policy

See [FRESH_AI_AUTOMATION_POLICY.md](./FRESH_AI_AUTOMATION_POLICY.md) for the target policy
for zero-approval routine work, automated knowledge validation, reversible execution,
pre-authorized external actions, and audit logging. The policy is not evidence that all
listed workflows have shipped.
