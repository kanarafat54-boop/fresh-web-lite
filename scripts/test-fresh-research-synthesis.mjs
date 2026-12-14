import assert from "node:assert/strict";
import { build } from "esbuild";
import { pathToFileURL } from "node:url";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempDir = await mkdtemp(join(tmpdir(), "fresh-research-synthesis-"));
try {
  const bundle = await build({
    entryPoints: ["src/server/research/orchestrator.ts"],
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    packages: "bundle",
  });
  const modulePath = join(tempDir, "research-orchestrator.mjs");
  await writeFile(modulePath, bundle.outputFiles[0].text, "utf8");
  const { synthesizeResearch } = await import(pathToFileURL(modulePath).href);

  const result = synthesizeResearch([
    {
      provider: "Tavily",
      answer: "A sample answer that should not be mistaken for a verified fact.",
      sources: [
        { title: "First result", url: "https://www.example.com/article/?utm_source=feed#top", snippet: "A specific source excerpt.", provider: "Tavily" },
        { title: "Duplicate tracking URL", url: "https://example.com/article", snippet: "A longer specific source excerpt that preserves useful context.", provider: "Tavily" },
        { title: "Subdomain duplicate", url: "https://news.example.com/another", snippet: "Same publisher domain.", provider: "Tavily" },
        { title: "Second domain", url: "https://second.test/story", snippet: "Independent domain excerpt.", provider: "Tavily" },
      ],
    },
    {
      provider: "Tavily",
      answer: "A different answer summary; difference alone is not a contradiction.",
      sources: [
        { title: "Third domain", url: "https://third.test/story", snippet: "Third independent excerpt.", provider: "Tavily" },
        { title: "Fourth domain", url: "https://fourth.test/story", snippet: "Fourth independent excerpt.", provider: "Tavily" },
      ],
    },
  ]);

  assert.equal(result.sources.length, 5, "canonical URLs must be deduplicated while distinct paths remain");
  assert.equal(result.sources[0].url, "https://example.com/article", "tracking params, fragment, www and trailing slash must be normalized");
  assert.match(result.sources[0].snippet, /longer specific source excerpt/, "duplicate merge should preserve the richer excerpt");
  assert.equal(result.verification.uniqueDomains, 4, "subdomains must not inflate publisher diversity");
  assert.equal(result.verification.independentPasses, 1, "repeated searches through one provider are not independent provider passes");
  assert.equal(result.verification.confidence, "low", "one provider must not produce medium retrieval confidence");
  assert.equal(result.verification.contradictionsDetected, false, "different generated summaries alone must not trigger contradiction claims");
  assert.equal(result.claims.length, 5, "claims must be generated from deduplicated source records");
  for (const claim of result.claims) {
    assert.equal(claim.sourceUrls.length, 1, "each evidence claim must cite exactly its source");
    assert.ok(result.sources.some((source) => source.url === claim.sourceUrls[0]), "claim citation must resolve to a returned source");
    assert.equal(claim.status, "unverified", "search excerpts must not be presented as entailment-verified claims");
  }

  const multiProvider = synthesizeResearch([
    {
      provider: "Tavily",
      answer: "First provider result.",
      sources: [
        { title: "A", url: "https://a.example/article", snippet: "Evidence from source A.", provider: "Tavily" },
        { title: "B", url: "https://b.example/article", snippet: "Evidence from source B.", provider: "Tavily" },
        { title: "C", url: "https://c.example/article", snippet: "Evidence from source C.", provider: "Tavily" },
      ],
    },
    {
      provider: "OpenAlex",
      answer: "Second provider result.",
      sources: [
        { title: "D", url: "https://d.example/article", snippet: "Evidence from source D.", provider: "OpenAlex" },
        { title: "E", url: "https://e.example/article", snippet: "Evidence from source E.", provider: "OpenAlex" },
        { title: "F", url: "https://f.example/article", snippet: "Evidence from source F.", provider: "OpenAlex" },
      ],
    },
  ]);
  assert.equal(multiProvider.verification.independentPasses, 2, "distinct provider adapters should be counted separately");
  assert.equal(multiProvider.verification.confidence, "medium", "medium retrieval confidence requires multiple providers and diverse publishers");

  const weak = synthesizeResearch([{
    provider: "Tavily",
    answer: "One-source summary.",
    sources: [{ title: "One source", url: "https://only.test/article", provider: "Tavily" }],
  }]);
  assert.equal(weak.verification.confidence, "low", "one source without an excerpt must stay low confidence");
  assert.equal(weak.claims[0].confidence, 0.2, "title-only claims should carry lower confidence than excerpts");
  assert.equal(weak.claims[0].status, "unverified");
  console.log("Fresh research synthesis tests: PASS (canonical dedupe, source diversity, exact provenance, confidence calibration)");
} finally {
  await rm(tempDir, { recursive: true, force: true });
}
