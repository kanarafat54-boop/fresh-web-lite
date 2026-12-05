"""Fail-closed consistency checks for the document-disjoint candidate pool.

This validates registry bookkeeping and safety policy only. It does not establish
semantic independence, pretraining decontamination, or benchmark readiness.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
CANDIDATE_POOL_PATH = ROOT / "runs" / "fresh-ai-document-disjoint-candidate-audit-v1.json"
EXPECTED_SCHEMA = "fresh-ai-document-disjoint-candidate-audit-v1"
EXPECTED_STATUS = "candidate-pool-only"
EXPECTED_SELECTED_CHUNKS = 221
PROTECTED_FLAGS = (
    "benchmark_ready",
    "candidate_selection_allowed",
    "training_run_authorized",
    "checkpoint_promotion_allowed",
    "runtime_switch_allowed",
    "production_changes_allowed",
)


def load_candidate_pool(path: Path = CANDIDATE_POOL_PATH) -> dict[str, Any]:
    """Load candidate-pool JSON; filesystem and JSON errors intentionally propagate."""
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError("candidate-pool document must be a JSON object")
    return value


def validate_candidate_pool(audit: Any) -> list[str]:
    """Return deterministic validation errors; malformed structures fail closed."""
    errors: list[str] = []
    if not isinstance(audit, dict):
        return ["candidate-pool document must be a JSON object"]

    if audit.get("schema") != EXPECTED_SCHEMA:
        errors.append("unexpected candidate-pool schema")
    if audit.get("status") != EXPECTED_STATUS:
        errors.append("candidate-pool status must remain candidate-pool-only")

    selection = audit.get("candidate_selection")
    if not isinstance(selection, dict):
        errors.append("candidate_selection must be an object")
        selection = {}

    documents = audit.get("documents")
    if not isinstance(documents, list):
        errors.append("documents must be an array")
        documents = []

    declared_document_count = selection.get("document_count")
    if type(declared_document_count) is not int or declared_document_count != 20:
        errors.append("candidate document_count must remain 20")
    if len(documents) != 20:
        errors.append("candidate documents array must contain exactly 20 entries")

    max_per_document = selection.get("max_chunks_per_document")
    if type(max_per_document) is not int or max_per_document <= 0:
        errors.append("max_chunks_per_document must be a positive integer")
        max_per_document = 0

    seen_paths: set[str] = set()
    total_candidates = 0
    total_selected = 0
    for index, document in enumerate(documents):
        if not isinstance(document, dict):
            errors.append(f"documents[{index}] must be an object")
            continue
        path = document.get("path")
        if not isinstance(path, str) or not path.strip():
            errors.append(f"documents[{index}].path must be a non-empty string")
        elif path in seen_paths:
            errors.append(f"duplicate candidate document path: {path}")
        else:
            seen_paths.add(path)

        candidates = document.get("candidate_chunks")
        selected = document.get("selected_chunks")
        if type(candidates) is not int or candidates < 0:
            errors.append(f"documents[{index}].candidate_chunks must be a non-negative integer")
            continue
        if type(selected) is not int or selected < 0:
            errors.append(f"documents[{index}].selected_chunks must be a non-negative integer")
            continue
        if selected > candidates:
            errors.append(f"documents[{index}].selected_chunks exceeds candidate_chunks")
        if max_per_document and selected > max_per_document:
            errors.append(f"documents[{index}].selected_chunks exceeds per-document cap")
        total_candidates += candidates
        total_selected += selected

    if selection.get("available_chunks") != 308:
        errors.append("available_chunks must remain 308")
    if total_candidates != 308:
        errors.append("sum of document candidate_chunks must equal 308")
    if selection.get("selected_unique_chunks") != EXPECTED_SELECTED_CHUNKS:
        errors.append("selected_unique_chunks must remain 221")
    if total_selected != EXPECTED_SELECTED_CHUNKS:
        errors.append("sum of document selected_chunks must equal 221")

    promotion = audit.get("promotion")
    if not isinstance(promotion, dict):
        errors.append("promotion must be an object")
        promotion = {}
    for flag in PROTECTED_FLAGS:
        if promotion.get(flag) is not False:
            errors.append(f"promotion.{flag} must remain false")

    return errors


def main() -> int:
    try:
        audit = load_candidate_pool()
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as exc:
        print(f"FAIL: unable to load candidate-pool JSON safely: {exc}")
        return 1

    errors = validate_candidate_pool(audit)
    if errors:
        for error in errors:
            print(f"FAIL: {error}")
        return 1
    print("Fresh AI document-disjoint candidate pool: PASS (221 selected chunks; all promotion and runtime gates disabled).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
