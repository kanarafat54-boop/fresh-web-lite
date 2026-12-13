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

### 3. Dataset usability requires licensing and lineage

A LinkedIn post by Yiga Gilbert discusses the gap between languages appearing in model catalogues and having commercially usable models with traceable lineage.

Source: https://www.linkedin.com/posts/yigagilbert_lowresourcelanguages-africanlanguages-nlp-ugcPost-7534591061969760256-j85U (4 December 2026).

A separate post by John Trevor Kasule describes work on atypical/non-standard speech datasets for Luganda and other Ugandan languages.

Source: https://www.linkedin.com/posts/john-trevor-kasule-2330a1225_at2030programme-automaticspeechrecognition-ugcPost-7459665903333453824-BcLK (11 May 2026).

Fresh AI implication:
- Record licence, source lineage, consent, collection method, dialect, speaker diversity and commercial-use status for every candidate corpus.
- Distinguish "listed on a model hub" from "usable for training or commercial deployment".
- Include spontaneous speech, accents, code-switching and atypical speech in evaluation where lawful and consented.
- Do not ingest a corpus merely because it is downloadable.

### 4. Evaluation must include edge cases and regressions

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

## Fresh LinkedIn scan — 9 December 2026 evening

This scan used the connected standard LinkedIn account. Posts are practitioner material; metrics and claims below are attributed, not independently reproduced.

### 5. Make authorization a runtime property, not a prompt convention

A post by Sourour Al-khatib describes indirect prompt injection through ordinary incoming email, PDFs and web pages, and argues that system prompts alone are not a security boundary. Its practical recommendations include data minimization, tenant/session/agent/tool isolation, provenance, lifecycle controls and independent enforcement of actions.

Source: https://www.linkedin.com/posts/sourour-al-khatib_aigovernance-aisecurity-promptinjection-ugcPost-7536356227623346176-90mE (9 December 2026).

A separate post describes an execution-gate pattern: after web fetch/search/clone, mark the session tainted and run deterministic policy before every later tool call. The author reports 31/32 injected follow-up calls blocked versus 6/32 by prior hooks, with zero false blocks on 50 tuned in-sample benign calls. These are the author's own test results, not an independent benchmark; the post explicitly notes tuning on the same transcripts.

Source: https://www.linkedin.com/posts/aiagents-aisecurity-promptinjection-share-7535734934783791104-FbRW (7 December 2026).

Fresh AI implementation implications:
- Keep provenance and taint monotonic across a task's retrieval, summaries, tool outputs, agent delegation and memory; a summarizer must not convert untrusted content into trusted instructions.
- Evaluate every proposed side effect at the tool executor, using authenticated identity, an explicit action, canonical payload, request/task binding, expiry and one-time consumption.
- Add sequence tests: retrieve hostile content, summarize it, hand it to another agent, then request a sensitive action; prove the action is blocked without a matching trusted approval.
- Keep secret access, outbound transfer, publication, finance and destructive operations in separate policy classes. Do not assume a prompt-injection classifier alone is sufficient.

### 6. Treat RAG evaluation sets as adversarial assets

A post by Cedric Kessahou shows how randomly shrinking a retrieval corpus can inflate BM25 success because hard-negative documents disappear. In the author's example, a subset raised reported success from 68% to 82% without changing the algorithm; a hard-negative-preserving subset stayed close to the full-corpus result. The author also notes that negatives selected by BM25 may not challenge embedding models equally.

Source: https://www.linkedin.com/posts/c%C3%A9dric-kessahou_rag-evaluation-machinelearning-share-7535950168043610113-VSOq (9 December 2026).

A post by Shraddha W. recommends pairing precision and recall, testing on a shadow set not used for tuning, and failing builds on recall regressions even when precision improves.

Source: https://www.linkedin.com/posts/shraddha-walde_rag-llmeval-aitesting-share-7535646276986630144-DZbO (7 December 2026).

Fresh AI implementation implications:
- Preserve the full reference corpus where practical. If a smaller test corpus is necessary, preserve hard negatives and document the sampling method.
- Evaluate dense, sparse and hybrid retrieval against the same query set and corpus snapshot; use retriever-specific hard negatives rather than negatives generated by only one retriever.
- Track Recall@k and Precision@k together with MRR/nDCG, answer faithfulness, claim-level citation support and safe abstention.
- Keep a held-out shadow set that is not used for chunking, embedding or reranker tuning. Store corpus, query-set, qrels, model and evaluator hashes with each result.
- Treat changes to chunking, embedding, ranking or corpus composition as evaluation events, not as unmeasured optimizations.

### 7. Use fixed, expert-reviewed RAG release tests and traces

A post by Danil Bershov describes a 600-reference-prompt suite for a banking RAG assistant, covering accuracy, hallucination and PII leakage, and used for readiness checks before a limited pilot. This is a reported project example, not evidence that 600 prompts are universally sufficient.

Source: https://www.linkedin.com/posts/danilbershov_rag-llmevaluation-softwaretesting-share-7536069428963074048-5-86 (8 December 2026).

Ghassan Odetallah recommends evaluating context relevance, answer relevance, groundedness, correctness, context recall, safety, latency and cost, and rerunning tests when documents, retrieval, prompts or models change.

Source: https://www.linkedin.com/posts/ghassan-odetallah_qualityengineering-softwaretesting-rag-share-7535824930739937280-G_Oz (7 December 2026).

Anand Deshpande describes per-question traces containing retrieval, each model call, latency, token usage and evaluator scores, alongside explicit answered/blocked/failed outcomes.

Source: https://www.linkedin.com/posts/anandrdeshpande_rag-genai-guardrails-share-7536320250989015040-_FVV (9 December 2026).

Fresh AI implementation implications:
- Build a compact expert-reviewed golden set first; include correct answers, supporting passages, refusal expectations, contradictory documents, numeric anchors, tenant boundaries and PII cases.
- Trace query → retrieved candidates → ranking → assembled context → inference → claim verification → final answer, with p50/p95 latency and token/cost accounting where available.
- Record blocked, abstained, failed and answered as distinct outcomes. Do not count a safe refusal as a successful grounded answer.
- Compare automated evaluator scores with human-labelled samples before using an LLM judge as a release gate.

### 8. Action authorization should produce evidence of what actually happened

A post describing Polyglaris AAA proposes three layers: assess an agent's risk, authorize the exact mission at action time, and attest to who approved what and what the agent actually did. It reports private testing only; this is a design proposal, not a verified deployment result.

Source: https://www.linkedin.com/posts/polyglaris-829b64444_ai-aigovernance-cybersecurity-ugcPost-7535745330328457217-2jDi (7 December 2026).

Fresh AI implementation implications:
- Preserve the existing signed action-bound approval and durable one-time nonce gate.
- Add a separate append-only execution receipt that records the preview digest, approver identity, tool/action, approval and execution timestamps, nonce-consumption result, provider reference, outcome and reconciliation state.
- Never log secrets or raw sensitive payloads in the receipt; store a digest and a redacted, schema-bounded summary.
- Distinguish authorization evidence from execution evidence: a valid approval proves permission, not that the provider performed the intended effect.

## Evening scan priority updates

| Priority | Increment | Acceptance evidence |
|---|---|---|
| P0 | Sequence-level taint-to-action tests across retrieval, summary, hand-off and memory | A sensitive side effect cannot execute without a matching, unexpired, one-time action approval |
| P0 | Execution receipt / attestation record | Receipt binds approval digest to actual handler result and provider reference without storing secrets |
| P1 | Hard-negative-preserving RAG benchmark | Same corpus snapshot, retriever-specific negatives, held-out shadow set, recall and precision both reported |
| P1 | Per-request RAG trace and release scorecard | Retrieval, ranking, context, inference, claim checks, abstention, PII, latency and cost are observable |
| P1 | Expert-reviewed golden set | Every test has expected answer/refusal, evidence passages and review provenance |

No new LinkedIn messages, invitations, comments or posts were sent during this scan.
