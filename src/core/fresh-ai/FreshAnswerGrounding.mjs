/**
 * Conservative answer-to-evidence alignment.
 * Lexical alignment records citation support only; it never establishes truth.
 */
const STOP = new Set(["the","and","for","with","from","that","this","was","were","are","is","has","have","had","will","would","could","should","about","into","than","then","their","there","they","them","you","your","our","its","also","only","more","most","some","such","very","not","but","can","may","might","must","who","what","when","where","why","how","according","reported","says","said"]);
function terms(value) {
  return new Set((String(value ?? "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter((word) => !STOP.has(word)));
}
function splitClaims(answer) {
  return String(answer ?? "").split(/\n+|(?<=[.!?])\s+/u).map((part) => part.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "").trim()).filter((part) => part.length >= 12 && /[\p{L}\p{N}]/u.test(part));
}
export function groundFreshAnswer(answer, evidence = []) {
  const sources = Array.isArray(evidence) ? evidence.filter((item) => item && typeof item.id === "string" && typeof item.source === "string") : [];
  return splitClaims(answer).map((statement, index) => {
    const claimTerms = terms(statement);
    const matches = sources.map((item) => {
      const sourceTerms = terms([item.claim, item.sourceTitle, item.sourceSnippet].filter(Boolean).join(" "));
      const overlap = [...claimTerms].filter((term) => sourceTerms.has(term));
      const coverage = claimTerms.size ? overlap.length / claimTerms.size : 0;
      const sourceClaim = String(item.claim ?? "").trim().toLowerCase();
      const exact = Boolean(sourceClaim) && (sourceClaim.includes(statement.toLowerCase()) || statement.toLowerCase().includes(sourceClaim));
      return { item, overlap, coverage, score: exact ? 1 : coverage };
    }).filter((match) => match.overlap.length >= 2 && match.coverage >= 0.35 || match.score === 1)
      .sort((a, b) => b.score - a.score || b.overlap.length - a.overlap.length);
    const supported = matches.length > 0;
    return {
      id: `answer-claim-${index + 1}`,
      statement,
      truth: "UNCERTAIN",
      confidence: supported ? Math.min(0.6, Math.max(...matches.map((match) => Number.isFinite(Number(match.item.confidence)) ? Number(match.item.confidence) : 0.5))) : 0,
      evidence: matches.slice(0, 3).map((match) => match.item),
      support: { status: supported ? "source-aligned" : "unsupported", evidenceIds: matches.slice(0, 3).map((match) => match.item.id), matchedTerms: matches[0]?.overlap ?? [] },
      correctness: "not-assessed",
    };
  });
}
export function summarizeFreshGrounding(claims) {
  const safe = Array.isArray(claims) ? claims : [];
  return {
    claimCount: safe.length,
    sourceAlignedCount: safe.filter((claim) => claim.support?.status === "source-aligned").length,
    unsupportedCount: safe.filter((claim) => claim.support?.status === "unsupported").length,
    correctnessAssessedCount: safe.filter((claim) => claim.correctness === "assessed").length,
  };
}

/**
 * Reports only conflicts explicitly grouped by upstream evidence resolution.
 * This avoids guessing that unrelated or merely differently worded claims disagree.
 */
export function detectFreshEvidenceConflicts(evidence = []) {
  const groups = new Map();
  for (const item of Array.isArray(evidence) ? evidence : []) {
    if (!item || typeof item.conflictGroupId !== "string" || !item.conflictGroupId.trim()) continue;
    const claim = String(item.claim ?? "").trim();
    if (!claim) continue;
    const group = groups.get(item.conflictGroupId) ?? [];
    group.push({ id: item.id, source: item.source, claim });
    groups.set(item.conflictGroupId, group);
  }
  return [...groups.entries()].flatMap(([conflictGroupId, items]) => {
    const distinctClaims = new Set(items.map((item) => item.claim.normalize("NFKC").toLowerCase().replace(/\\s+/gu, " ")));
    return distinctClaims.size > 1 ? [{
      conflictGroupId,
      evidenceIds: items.map((item) => item.id).filter(Boolean),
      claims: items,
      status: "conflicting-evidence",
    }] : [];
  });
}
