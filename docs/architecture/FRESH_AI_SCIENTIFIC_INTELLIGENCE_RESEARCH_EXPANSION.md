# Fresh AI Scientific Intelligence and Global Research Expansion

**Status:** Engineering proposal plus an initial research-integrity correction. This document is not evidence that Fresh AI has a trained reasoning model, internet-wide coverage, or production-ready research ingestion.

**Integration rule:** extend the existing Fresh AI runtime, `/api/research/search`, research orchestrator, TRUEMODE, Evidence Passports, claim-to-passage mapping, Fresh Intelligence persistence, capability registry, and existing evaluation infrastructure. Do not create a separate brain, duplicate source database, or bypass the Intelligence Gateway.

## 1. Correct scope: broad research, not an invented internet percentage

A literal claim that Fresh AI researches 95% of the entire internet is not measurable or currently achievable. The web is not the whole internet. Surface-web search indexes cover only part of publicly reachable pages; the deep web includes dynamic database results, authenticated services, private intranets, paywalled collections, and content that requires permission. The dark web is a distinct, intentionally hidden subset and is not a synonym for all deep-web material. The Congressional Research Service describes these distinctions and notes that private or commercial databases commonly require authentication and permission: https://www.everycrsreport.com/reports/IF12172.html.

Fresh must never claim to have searched sources it could not access. Replace the internet-wide percentage with measurable, versioned coverage targets:

- **Eligible connector coverage:** successful connector/query cells divided by all eligible cells in a versioned source matrix.
- **Benchmark retrieval recall:** known relevant records retrieved at k divided by all relevant records in a curated gold set.
- **Topic / region / language coverage:** report each dimension separately; never let high English/US coverage hide missing domains or languages.
- **Source freshness:** share of indexed records refreshed within a source-specific freshness window.
- **Provenance completeness:** records with required source identity, observed time, source time, provider, license/access status and content hash.
- **Evidence traceability:** claims linked to exact captured passages, with unsupported and unchecked statements visible.
- **Access coverage:** distinguish public/indexed, public/dynamic-unindexed, user-authorized authenticated, paywalled-without-entitlement, private/intranet, and unavailable sources.

A 95% target may be used for a clearly defined and published eligible-source/query benchmark. It must never be labelled “95% of the internet.”

## 2. Existing implementation inventory

The current `api/research/search.ts` route is the actual runtime entry point. It currently:

- Uses Tavily as its only external web-search provider.
- Offers quick, deep, global, live, academic, business, people and local modes.
- Runs two search queries for deep/global mode, but both currently use the same Tavily provider.
- Caps a pass at 16 results, applies a 12-second upstream timeout, and uses the existing durable research quota (6/minute, 30/hour, 100/day).
- Builds Evidence Passports from captured source metadata and maps answer statements to captured passages.
- Does not crawl or index the entire public web.

The existing `src/server/research/orchestrator.ts` deduplicates canonical URLs, groups publisher domains, and keeps claims unverified. Its former `independentPasses = domains.size` calculation conflated publisher-domain diversity with independent search-provider passes. The first code slice in this branch corrects that: provider diversity is counted from provider identity, while domain diversity remains a separate measure. A repeated query through one provider cannot be counted as an independent provider.

The existing claim-to-passage matcher is deterministic lexical/number/negation overlap. It proves only that a captured excerpt contains matching terms; it does not prove entailment, publisher authenticity, or truth. Evidence Passports fingerprint captured metadata/excerpts, not complete original pages. Keep those limits visible.

Other relevant foundations include canonical URL identity work, source/evidence reliability backlog, source registries, freshness assessment, trusted-source registry, knowledge version ledger, injection-safety boundaries, and Fresh AI capability status. The 428-question retrieval benchmark measures Fresh platform-document retrieval, not general external-web coverage.

## 3. Research source fabric

Implement a provider-neutral adapter contract and add source families incrementally. Each adapter must declare its data scope, query semantics, authentication requirements, rate limits, pricing, terms/license, supported languages, freshness, pagination, failure modes, and attribution requirements.

### Open public and scholarly sources

Prioritize documented APIs and repositories with lawful public access:

- **Scholarly metadata and citation graphs:** OpenAlex, Crossref, Semantic Scholar.
- **Preprints and research papers:** arXiv, bioRxiv, medRxiv, institutional repositories.
- **Biomedical literature and trials:** PubMed E-utilities, Europe PMC, ClinicalTrials.gov.
- **Open-access full text:** CORE and repository OAI-PMH endpoints where permitted.
- **Standards, official documentation and public records:** standards bodies and vendor documentation where terms allow; government statistics, legislation, regulatory notices, patents, grants and public procurement datasets.
- **Open code and engineering evidence:** GitHub repositories, releases, issues, source files and test artifacts, with repository/license metadata.
- **Public knowledge graphs and catalogues:** Wikidata and other documented public APIs.
- **Global and local-language research:** African research networks, universities, public data portals, and datasets with verified language/dialect, speaker, consent and license metadata.

OpenAlex documents a public scholarly knowledge graph and API/data access: https://docs.openalex.org/. Crossref documents its REST API for scholarly metadata: https://www.crossref.org/documentation/retrieve-metadata/rest-api/. arXiv documents its API: https://info.arxiv.org/help/api/index.html. PubMed E-utilities are documented by NCBI: https://www.ncbi.nlm.nih.gov/books/NBK25501/. These are complementary indexes, not complete mirrors of the web.

### Deep-web access

Treat “deep web” as a set of distinct access classes, not one crawler target:

1. Public but unindexed database interfaces: use documented APIs, OAI-PMH, search forms, or permitted exports.
2. User-authorized authenticated services: connect only when the user has access and grants permission; keep data owner-scoped and respect service terms.
3. Subscription/paywalled collections: use only the user's existing lawful entitlement or an authorized institutional connector. Do not bypass paywalls, authentication, rate limits, or technical controls.
4. Private intranets and confidential workspaces: never crawl by default. Require explicit connection, scope, and authorization.
5. Dark-web/onion services: out of scope for the initial research fabric. Do not treat dark-web crawling as a way to reach the “missing 95%.” Any future specialized research requires a separate legal, security, privacy, and abuse-risk review.

The crawler must respect robots.txt, per-host politeness, request caps, content-type and size limits, redirect limits, SSRF protections, DNS-rebinding defenses, retention rules, takedown/removal, and license restrictions. Search-result discovery is not permission to ingest or train on the underlying content.

## 4. Query planning and evidence pipeline

1. Interpret the research question, intended decision, time horizon, geography, languages, modalities, and evidence standard.
2. Decompose it into answerable subquestions and explicit search facets.
3. Route each facet to appropriate source adapters; use parallel fan-out only within a bounded cost, time, and request budget.
4. Retrieve records and full text only where permitted; record provider, query, retrieval time, pagination, source timestamps, access class and errors.
5. Canonicalize source identity conservatively; deduplicate exact/near duplicates without erasing meaningful query parameters, versions, translations or publisher relationships.
6. Capture immutable Evidence Passports and exact source passages with hashes and offsets.
7. Separate primary sources, secondary reporting, preprints, datasets, opinions, and generated summaries.
8. Extract atomic claims; map each claim to exact passages; identify support, contradiction, qualification, absence, and unresolved disagreement. Lexical passage matching remains “passage found,” never semantic verification.
9. Apply domain-specific independent checks: exact arithmetic/symbolic solvers for mathematics, dimensional analysis and numerical checks for physics, conservation checks for chemistry, sequence/annotation references for biology, and executable tests for code.
10. Synthesize only what the evidence supports. State unknowns, inaccessible sources, stale evidence, disagreement, missing regions/languages, and unchecked answer spans.
11. Persist only through existing authorized Fresh Intelligence pathways. Research retrieval does not authorize training, global knowledge promotion, or model/checkpoint changes.

## 5. Scientific intelligence integration

Use specialized replaceable tools as components of one Fresh-owned reasoning workflow:

- **Mathematics:** exact rational arithmetic, symbolic algebra, equations/systems, linear algebra, calculus and differential equations; use a safe parser and a tested symbolic/numeric backend, not `eval`.
- **Physics and engineering:** units/dimensions, conservation laws, explicit assumptions, bounded numerical simulation, and comparison against analytical solutions.
- **Chemistry:** equation balancing, atom/charge conservation, stoichiometry and safe reference-data lookup.
- **Biology:** sequence-format validation, reference-backed annotation and explicit distinction between computational prediction and experimental evidence.
- **Computer science:** code analysis, reproducible tests, complexity estimates, and sandboxed execution only when a safe execution boundary exists.
- **Statistics and uncertainty:** distributions, intervals, calibration, sample-size and bias checks, and explicit limits on causal inference.
- **General reasoning:** decomposition, competing hypotheses, retrieval, tool selection, contradiction handling, explanation, correction, and conversation continuity.

The scientific reasoning engine must expose inputs, assumptions, method, derivation or concise rationale, evidence references, verification status, uncertainty, and failure classification. Do not expose private hidden chain-of-thought. A mathematical library or retrieval index is not a general reasoning model.

## 6. Evaluation and release gates

Build a frozen, versioned benchmark with a public/private split and source-separated train/evaluation sets. Every case needs an authoritative reference or independent adjudication, exact input/output, expected evidence, scoring rubric, source hashes, and reproducible runner.

Initial categories:

- Nonlinear equation derivation and independent substitution check.
- Differential equation solution with initial/boundary conditions.
- Physics problem with changing forces, units, and conservation.
- Chemical reaction balancing and atom/charge conservation.
- DNA-to-protein task with correct genetic code/reference and strand handling.
- Multi-condition logic problem with counterexample testing.
- Build/debug algorithm with executable tests and complexity analysis.
- Sourced scientific question with primary/secondary-source separation and claim-level passage checks.
- New-concept learning and transfer to a held-out example without training/evaluation leakage.
- Long conversation with entity/constraint continuity and explicit correction of a planted error.
- Multidisciplinary mathematics/physics/engineering problem with independently checked outputs.

Report accuracy, exactness, reasoning-quality rubric, citation correctness, unsupported-claim rate, abstention quality, contradiction recall, freshness, language/region slices, latency, memory, cost, and repeatability. Keep provider/model assistance scores separate from Fresh-owned runtime scores. A Gemini/ChatGPT/Claude review is an external review, not proof that Fresh itself can perform the task.

## 7. Phased implementation

- **Slice A — correctness:** fix provider-independence accounting and add regression tests. Keep publisher diversity separate.
- **Slice B — source matrix:** create a versioned registry of open/public APIs and access classes; add OpenAlex, Crossref and arXiv metadata adapters first, then biomedical and repository sources where useful.
- **Slice C — query planner:** facet fan-out, language/region coverage, bounded retries, pagination and cost/time budgets.
- **Slice D — evidence quality:** full-text capture where permitted, source lineage, duplicate/translation detection, freshness and claim-level verification beyond lexical overlap.
- **Slice E — scientific solvers:** add one domain at a time with reference solutions and independent checks.
- **Slice F — benchmarks:** source-separated held-out tests, retrieval baselines, adversarial cases, and regression gates.
- **Slice G — runtime integration:** connect through existing Fresh AI gateway/capability registry; keep unavailable capabilities explicitly unavailable.
- **Slice H — expansion:** user-authorized deep-web connectors and additional modalities only after security, access and legal review.

## 8. Non-negotiable boundaries

- No claim of 95% internet coverage; publish only measurable benchmark/corpus coverage.
- No unauthorized access, paywall bypass, private-network crawling, or credential sharing.
- No broad crawling until robots, SSRF, DNS-rebinding, quotas, takedown and retention protections are proven.
- No duplicate knowledge graph or source table when existing Fresh Intelligence records can be extended.
- No production schema/configuration/deployment changes in this workstream without explicit approval.
- No paid API, model, database, or compute usage without cost visibility and approval; free/open sources first.
- No model training, feedback ingestion, checkpoint promotion, or runtime switch without existing consent, provenance, evaluation and approval gates.
- No claim of AGI/ASI/superintelligence, consciousness, or fully trained Fresh-owned inference without independent evidence.

## 9. References and research basis

- Congressional Research Service, *The Dark Web: An Overview* (2024): https://www.everycrsreport.com/reports/IF12172.html
- Walters, *Comparing conventional and alternative mechanisms of discovering and accessing the scientific literature* (PNAS, 2025): https://pmc.ncbi.nlm.nih.gov/articles/PMC12260569/
- NCBI PubMed E-utilities: https://www.ncbi.nlm.nih.gov/books/NBK25501/
- OpenAlex API documentation: https://docs.openalex.org/
- Crossref REST API: https://www.crossref.org/documentation/retrieve-metadata/rest-api/
- arXiv API: https://info.arxiv.org/help/api/index.html

All source coverage, access status, and benchmark performance must be rechecked at implementation time. This document is an architecture and research plan, not a claim that these adapters or capabilities are already deployed.
