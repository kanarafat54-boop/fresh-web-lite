# Fresh AI research intake — 9 December 2026

Status: research notes only. No model training, production database change, deployment, or merge was performed.

## Evidence handling

LinkedIn posts are practitioner reports and ideas, not independently verified security results. The public research papers below have stronger methodological detail, but their reported results remain bounded by their datasets, models, environments, and evaluators. Do not convert a reported benchmark result into a general production guarantee.

## Findings from LinkedIn

### 1. Trust taint must survive internal agent transitions

A practitioner post describes a deterministic "exec-gate" pattern: after web retrieval or cloning, the session is marked tainted; before each subsequent tool call, a deterministic policy checks whether the action could expose secrets or create another unsafe side effect.

Source: https://www.linkedin.com/posts/aiagents-aisecurity-promptinjection-share-7535734934783791104-FbRW (7 December 2026).

Fresh AI implication:
- Keep the existing untrusted-output envelope across retrieval, prompt assembly, tool outputs, agent hand-offs and memory writes.
- Do not clear taint merely because a message was summarized, stored, or passed to another agent.
- Evaluate the proposed action at the final execution boundary; a prompt instruction is not an authorization control.
- Add sequence tests where an untrusted retrieval is followed several steps later by a sensitive tool call.

### 2. Financial agents need effect-level checks, not successful HTTP responses

A practitioner post describes a refund returning HTTP 200 while being applied to the wrong transaction, alongside prompt injection, excessive tool permissions, and duplicate refunds after timeouts.

Source: https://www.linkedin.com/posts/dishantsalunke_aiproductmanagement-aiagents-aisecurity-ugcPost-7536382840838639616-riAa (9 December 2026).

Fresh AI implication:
- Bind the approved action to the exact invoice/payment reference, amount, currency, user, tool and idempotency key.
- Test retries and timeout ambiguity against duplicate or mismatched refunds.
- Treat provider success responses as untrusted until local records reconcile to the same reference and exact amount/currency.
- Keep "request submitted", "provider accepted", "paid" and "settled" as distinct states.

### 3. Retrieval relevance is not evidential support

A direct LinkedIn discussion with Arpit Kumawat on 9 December emphasised claim-level source alignment, citation precision, evidence coverage, contradiction detection, source reliability and abstention. He also raised LangGraph state management, checkpointing and conditional execution.

Source context: LinkedIn conversation with Arpit Kumawat in the connected account. This is a private inbox discussion, not a public post.

Fresh AI implication:
- Score each answer claim against its supporting source passages.
- Separate relevant retrieval from entailment/support.
- Track citation precision, evidence coverage, contradiction rate, and abstention when evidence is missing.
- Preserve source identifiers through summarisation and agent hand-offs.

### 4. Dataset usability requires licensing and lineage

A LinkedIn post by Yiga Gilbert discusses the gap between languages appearing in model catalogues and having commercially usable models with traceable lineage.

Source: https://www.linkedin.com/posts/yigagilbert_lowresourcelanguages-africanlanguages-nlp-ugcPost-7534591061969760256-j85U (4 December 2026).

A separate post by John Trevor Kasule describes work on atypical/non-standard speech datasets for Luganda and other Ugandan languages.

Source: https://www.linkedin.com/posts/john-trevor-kasule-2330a1225_at2030programme-automaticspeechrecognition-ugcPost-7459665903333453824-BcLK (11 May 2026).

Fresh AI implication:
- Record licence, source lineage, consent, collection method, dialect, speaker diversity and commercial-use status for every candidate corpus.
- Distinguish "listed on a model hub" from "usable for training or commercial deployment".
- Include spontaneous speech, accents, code-switching and atypical speech in evaluation where lawful and consented.
- Do not ingest a corpus merely because it is downloadable.

### 5. Evaluation must include edge cases and regressions

A LinkedIn post by Ashish Kumar recommends automated evaluation gates and a maintained golden dataset rather than manual spot checks alone.

Source: https://www.linkedin.com/posts/ashish-kumar-41188132_llmops-aiengineering-evals-share-7533746607415279616-Oj0w (2 December 2026).

Fresh AI implication:
- Keep a small, versioned, deterministic regression suite in CI.
- Add adversarial, rare, privacy-sensitive and cross-document cases.
- Report benign utility and security failures separately.
- Preserve dataset hashes, evaluator versions and expected outcomes.

## Additional public research to review

1. **Orchestration-Level Prompt-Injection Defense for Multi-Agent LLM Systems** (4 December 2026): reports that screening internal agent transitions and sharing session state improved containment in its tested LangGraph travel-booking environment. Its reported attack reductions and false-positive/utility costs are specific to its benchmark and setup. https://www.sciencedirect.com/science/article/pii/S294971912600049X

2. **Authorization assurance for tool-using LLM agents** (10 November 2026): a structured review argues that authorization claims must be tied to the actual enforcement and observation boundary. It identifies gaps in the reviewed corpus around trajectory-wide effective privilege, revocation and delegation containment. This supports adding post-revocation and cross-agent delegation tests, not claiming those controls are absent everywhere. https://link.springer.com/article/10.1007/s10207-026-01343-w

3. **A General-Purpose Policy and Enforcement Layer for Secure Agent Tool Calls** (3 December 2026): proposes an effect-oriented policy layer between the agent and the environment, with decisions enforced before state changes. Relevant design pattern: centralise policy decisions at the side-effect boundary and report false-allow/false-deny as well as utility. https://arxiv.org/abs/2612.05202

4. **Does Safety Reasoning Travel?** (2026): evaluates prompt-injection monitoring across English, French, Chinese, Arabic, Hindi and Swahili in paired AgentDojo scenarios. The paper reports that an English-derived tool-call monitor retained recall in its tested settings. Do not infer equivalent performance for Luganda or other untested languages; build separate language-specific and code-switching evaluations. https://aclanthology.org/2026.oracle-main.13/

5. **MakerereNLP: Text & Speech for East Africa**: identifies potential research and dataset work across Luganda, Swahili, Runyankore-Rukiga, Acholi and selected Luhya languages. Treat this as a collaboration and dataset-discovery lead; independently verify current availability, licence and consent before any use. https://www.masakhane.io/ongoing-projects/makererenlp-text-speech-for-east-africa

## Prioritised Fresh AI work queue

| Priority | Work item | Evidence required |
|---|---|---|
| P0 | End-to-end trust-taint propagation through retrieval, prompts, tools, agent hand-offs and memory | Integration tests showing taint cannot be dropped by summarisation, storage or delegation |
| P0 | Exact action-bound authorization at every side-effect executor | Identity/action/payload/task/expiry/nonce mismatch and replay tests; observe protected state |
| P0 | Financial effect reconciliation | Exact invoice/payment/refund/payout reference, amount, currency and provider settlement match |
| P1 | Claim-level RAG evaluation | Claim/source entailment, citation precision, evidence coverage, contradiction and abstention metrics |
| P1 | Security evaluation with paired effect and authorization oracles | Unauthorized effects, false allows/denies, benign utility, retries, revocation and delegation |
| P1 | Dataset provenance and licence registry | Hash, source, licence, consent, language/dialect, split, contamination and permitted use |
| P2 | Luganda/Swahili and code-switching evaluation | Native-speaker reviewed test sets; spontaneous speech and adversarial prompts; separate held-out sets |

## Claims boundary

These notes identify implementation priorities. They do not establish that Fresh AI has achieved secure autonomy, universal prompt-injection resistance, production-grade authorization assurance, or validated low-resource language performance. Any claim must be tied to the exact code version, test corpus, environment and observed protected effect.
