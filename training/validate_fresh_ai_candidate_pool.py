"""Fail-closed consistency checks for the document-disjoint candidate pool.

This validates registry bookkeeping and recorded lexical-screen invariants only.
It does not establish semantic independence, pretraining decontamination, or
benchmark readiness. Chunk identity digest recomputation remains a separate
required gate until a committed chunk manifest exists.
"""
from __future__ import annotations

import ast
import hashlib
import math
import re
from pathlib import Path
from typing import Any

try:
    from training.strict_json import strict_json_loads
except ModuleNotFoundError:  # direct execution: python training/validate_fresh_ai_candidate_pool.py
    from strict_json import strict_json_loads

ROOT = Path(__file__).resolve().parent
REPO_ROOT = ROOT.parent
CANDIDATE_POOL_PATH = ROOT / "runs" / "fresh-ai-document-disjoint-candidate-audit-v1.json"
EXPECTED_SCHEMA = "fresh-ai-document-disjoint-candidate-audit-v1"
EXPECTED_STATUS = "candidate-pool-only"
EXPECTED_DOCUMENTS = 20
EXPECTED_CANDIDATES = 308
EXPECTED_SELECTED_CHUNKS = 221
EXPECTED_CAP = 16
EXPECTED_QUESTION_VARIANTS = 2
EXPECTED_CORPUS_COUNTS = {"rows": 17096, "unique_targets": 14947, "unique_inputs": 11804, "allowlisted_document_count": 24}
PROTECTED_FLAGS = (
    "benchmark_ready",
    "candidate_selection_allowed",
    "training_run_authorized",
    "checkpoint_promotion_allowed",
    "runtime_switch_allowed",
    "production_changes_allowed",
)


def _exact_int(value: Any) -> bool:
    return type(value) is int


def _sha256(value: Any) -> bool:
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{64}", value) is not None


def _load_generator_exclusions(repo_root: Path) -> tuple[set[str], set[str]]:
    generator_path = repo_root / "scripts" / "generate-fresh-knowledge-from-docs.mjs"
    source = generator_path.read_text(encoding="utf-8")
    exclusions: list[set[str]] = []
    for name in ("ALLOWLIST", "DENYLIST"):
        match = re.search(rf"const\\s+{name}\\s*=\\s*(\\[[\\s\\S]*?\\]);", source)
        if match is None:
            raise ValueError(f"unable to locate {name} in training knowledge generator")
        values = ast.literal_eval(match.group(1))
        if not isinstance(values, list) or any(not isinstance(value, str) for value in values):
            raise ValueError(f"{name} must be a JavaScript array of string literals")
        exclusions.append(set(values))
    return exclusions[0], exclusions[1]


def load_candidate_pool(path: Path = CANDIDATE_POOL_PATH) -> dict[str, Any]:
    value = strict_json_loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError("candidate-pool document must be a JSON object")
    return value


def validate_candidate_pool(audit: Any, repo_root: Path = REPO_ROOT) -> list[str]:
    errors: list[str] = []
    if not isinstance(audit, dict):
        return ["candidate-pool document must be a JSON object"]

    if audit.get("schema") != EXPECTED_SCHEMA:
        errors.append("unexpected candidate-pool schema")
    if audit.get("status") != EXPECTED_STATUS:
        errors.append("candidate-pool status must remain candidate-pool-only")

    source_revision = audit.get("source_revision")
    if not isinstance(source_revision, str) or re.fullmatch(r"[0-9a-f]{40}", source_revision) is None:
        errors.append("source_revision must be a 40-character lowercase commit SHA")

    corpus = audit.get("training_corpus")
    if not isinstance(corpus, dict):
        errors.append("training_corpus must be an object")
        corpus = {}
    if not _sha256(corpus.get("sha256")):
        errors.append("training_corpus.sha256 must be a 64-character lowercase SHA-256")
    for field, expected in EXPECTED_CORPUS_COUNTS.items():
        value = corpus.get(field)
        if not _exact_int(value) or value != expected:
            errors.append(f"training_corpus.{field} must be exactly {expected}")

    selection = audit.get("candidate_selection")
    if not isinstance(selection, dict):
        errors.append("candidate_selection must be an object")
        selection = {}
    documents = audit.get("documents")
    documents_is_list = isinstance(documents, list)
    if not documents_is_list:
        errors.append("documents must be an array")
        documents = []

    for field, expected in (
        ("document_count", EXPECTED_DOCUMENTS),
        ("available_chunks", EXPECTED_CANDIDATES),
        ("max_chunks_per_document", EXPECTED_CAP),
        ("selected_unique_chunks", EXPECTED_SELECTED_CHUNKS),
        ("question_variants_per_chunk", EXPECTED_QUESTION_VARIANTS),
    ):
        value = selection.get(field)
        if not _exact_int(value) or value != expected:
            errors.append(f"candidate_selection.{field} must be exactly {expected}")

    if selection.get("independent_reference_units") is not None:
        errors.append("candidate_selection.independent_reference_units must remain null")
    if selection.get("resulting_question_rows_if_expanded") != EXPECTED_SELECTED_CHUNKS * EXPECTED_QUESTION_VARIANTS or not _exact_int(selection.get("resulting_question_rows_if_expanded")):
        errors.append("candidate_selection.resulting_question_rows_if_expanded must be exactly 442")
    if documents_is_list and len(documents) != EXPECTED_DOCUMENTS:
        errors.append("candidate documents array must contain exactly 20 entries")

    try:
        allowlist, denylist = _load_generator_exclusions(repo_root)
    except (OSError, UnicodeError, SyntaxError, ValueError) as exc:
        errors.append(f"training generator exclusions could not be verified: {exc}")
        allowlist, denylist = set(), set()

    seen_paths: set[str] = set()
    seen_paths_casefold: set[str] = set()
    seen_hashes: set[str] = set()
    total_candidates = 0
    total_selected = 0
    for index, document in enumerate(documents):
        if not isinstance(document, dict):
            errors.append(f"documents[{index}] must be an object")
            continue
        path = document.get("path")
        if not isinstance(path, str) or re.fullmatch(r"docs/[A-Za-z0-9_.-]+\.md", path) is None or "/../" in path or "/./" in path:
            errors.append(f"documents[{index}].path must be a canonical flat docs/*.md path")
        else:
            relative_path = path.removeprefix("docs/")
            if relative_path in allowlist:
                errors.append(f"candidate document is training-generator allowlisted: {relative_path}")
            if relative_path in denylist:
                errors.append(f"candidate document is training-generator denylisted: {relative_path}")
            if path in seen_paths:
                errors.append(f"duplicate candidate document path: {path}")
            seen_paths.add(path)
            folded_path = path.casefold()
            if folded_path in seen_paths_casefold:
                errors.append(f"case-insensitive duplicate candidate document path: {path}")
            seen_paths_casefold.add(folded_path)
            source_path = repo_root / path
            try:
                if source_path.is_symlink() or source_path.resolve().parent != (repo_root / "docs").resolve():
                    errors.append(f"documents[{index}].path must resolve to a regular file directly inside docs/")
                elif not source_path.is_file():
                    errors.append(f"documents[{index}].path does not exist in the checkout: {path}")
                else:
                    expected_hash = document.get("sha256")
                    actual_hash = hashlib.sha256(source_path.read_bytes()).hexdigest()
                    if not _sha256(expected_hash):
                        errors.append(f"documents[{index}].sha256 must be a 64-character lowercase SHA-256")
                    elif actual_hash != expected_hash:
                        errors.append(f"documents[{index}].sha256 does not match checkout bytes: {path}")
            except OSError as exc:
                errors.append(f"documents[{index}].path could not be verified: {exc}")
        digest = document.get("sha256")
        if isinstance(digest, str):
            if digest in seen_hashes:
                errors.append(f"duplicate candidate document sha256: {digest}")
            seen_hashes.add(digest)

        candidates = document.get("candidate_chunks")
        selected = document.get("selected_chunks")
        if not _exact_int(candidates) or candidates < 0:
            errors.append(f"documents[{index}].candidate_chunks must be a non-negative integer")
        if not _exact_int(selected) or selected < 0:
            errors.append(f"documents[{index}].selected_chunks must be a non-negative integer")
        if not _exact_int(candidates) or candidates < 0 or not _exact_int(selected) or selected < 0:
            continue
        if selected != min(candidates, EXPECTED_CAP):
            errors.append(f"documents[{index}].selected_chunks must equal min(candidate_chunks, 16)")
        total_candidates += candidates
        total_selected += selected

    if total_candidates != EXPECTED_CANDIDATES:
        errors.append("sum of document candidate_chunks must equal 308")
    if total_selected != EXPECTED_SELECTED_CHUNKS:
        errors.append("sum of document selected_chunks must equal 221")

    overlap = audit.get("overlap_audit")
    if not isinstance(overlap, dict):
        errors.append("overlap_audit must be an object")
        overlap = {}
    zero_fields = (
        "candidate_paths_in_training_generator_allowlist",
        "candidate_paths_in_training_metadata_source",
        "exact_normalized_chunk_matches_against_training_inputs_or_targets",
        "chunks_with_5gram_containment_at_least_0_20",
    )
    for field in zero_fields:
        value = overlap.get(field)
        if not _exact_int(value) or value != 0:
            errors.append(f"overlap_audit.{field} must be exact integer zero")
    for field, maximum, inclusive in (
        ("max_5gram_containment", 0.20, False),
        ("max_5gram_jaccard", 1.0, True),
    ):
        value = overlap.get(field)
        valid = isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
        if not valid or value < 0 or (value > maximum if inclusive else value >= maximum):
            bound = "<= 1.0" if inclusive else "< 0.20"
            errors.append(f"overlap_audit.{field} must be finite and in [0, {bound}]")

    for field in ("training_texts_compared", "all_pairs_5gram_screen_pairs", "hashing_vectorizer_features"):
        value = overlap.get(field)
        if not _exact_int(value) or value < 0:
            errors.append(f"overlap_audit.{field} must be a non-negative integer")

    digest = selection.get("selected_chunk_hashes_sha256")
    if not _sha256(digest):
        errors.append("candidate_selection.selected_chunk_hashes_sha256 must be a 64-character lowercase SHA-256")
    else:
        # Intentionally format-only: the PR does not yet contain the 221-item identity manifest
        # needed to independently recompute this aggregate digest.
        pass

    promotion = audit.get("promotion")
    if not isinstance(promotion, dict):
        errors.append("promotion must be an object")
        promotion = {}
    if set(promotion) != set(PROTECTED_FLAGS):
        errors.append("promotion must contain exactly the six approved policy keys")
    for flag in PROTECTED_FLAGS:
        if promotion.get(flag) is not False:
            errors.append(f"promotion.{flag} must remain false")

    return errors


def main() -> int:
    try:
        audit = load_candidate_pool()
    except (OSError, UnicodeError, ValueError) as exc:
        print(f"FAIL: unable to load candidate-pool JSON safely: {exc}")
        return 1
    errors = validate_candidate_pool(audit)
    if errors:
        for error in errors:
            print(f"FAIL: {error}")
        return 1
    print("Fresh AI candidate pool: PASS (registry invariants and checkout document hashes verified; chunk identity digest format only, not recomputed).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
