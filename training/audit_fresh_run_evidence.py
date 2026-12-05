"""Deterministic consistency checks for the source-backed Fresh AI run audits."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent
AUDIT_PATH = ROOT / "runs" / "fresh-unified-1-runs-2-9-audit-v1.json"
BENCHMARK_AUDIT_PATH = ROOT / "runs" / "fresh-unified-1-run4-run5-benchmark-audit-v1.json"


def _load(path: Path) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def load_audit(path: Path = AUDIT_PATH) -> dict[str, Any]:
    return _load(path)


def load_benchmark_audit(path: Path = BENCHMARK_AUDIT_PATH) -> dict[str, Any]:
    return _load(path)


def validate_audit(audit: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    if audit.get("schema") != "fresh-ai-run-evidence-audit-v1":
        errors.append("unexpected audit schema")
    if audit.get("policy", {}).get("promotionAllowed") is not False:
        errors.append("promotion must remain disabled")
    if audit.get("policy", {}).get("runtimeSwitchAllowed") is not False:
        errors.append("runtime switching must remain disabled")

    runs = {item.get("run"): item for item in audit.get("runs", [])}
    if set(runs) != {2, 4, 5}:
        errors.append("historical audit must contain exactly Runs 2, 4 and 5")

    run2 = runs.get(2, {})
    run2_training = run2.get("training", {})
    if run2_training.get("tokensSeen") != 0:
        errors.append("Run 2 zero-token manifest observation changed")
    if run2_training.get("finalTrainLoss") is not None or run2_training.get("rawFinalTrainLoss") != "NaN":
        errors.append("Run 2 non-finite loss must remain represented as null plus raw NaN")
    if run2.get("promotionEligible") is not False:
        errors.append("Run 2 must not be promotion eligible")

    run4 = runs.get(4, {})
    if run4.get("evaluation", {}).get("label") != "run4-leaky-reference":
        errors.append("Run 4 must retain its leaky-reference label")
    if run4.get("promotionEligible") is not False:
        errors.append("Run 4 must not be promotion eligible")
    run4_overlap = run4.get("independentlyReproducedDataHygiene", {})
    if run4_overlap.get("exactReferenceAnswerOverlapWithTrain") != 112:
        errors.append("Run 4 exact reference overlap with train must remain 112/224")
    if run4_overlap.get("exactReferenceAnswerOverlapWithValidation") != 11:
        errors.append("Run 4 exact reference overlap with validation must remain 11/224")

    run5 = runs.get(5, {})
    evaluation5 = run5.get("evaluation", {})
    if evaluation5.get("questions") != 224 or evaluation5.get("passRate") != 0:
        errors.append("Run 5 recall report must remain recorded as 0/224")
    hygiene5 = run5.get("dataHygiene", {})
    if hygiene5.get("exactOverlapAudit") != "independently-reproduced-pass":
        errors.append("Run 5 exact-overlap result must be independently reproduced")
    if hygiene5.get("independentlyReproducedInThisAudit") is not True:
        errors.append("Run 5 exact-overlap audit must be marked independently reproduced")
    if run5.get("sourceDocumentAudit", {}).get("sharedSourceDocuments") != 23:
        errors.append("Run 5 source-document overlap must remain 23/24")
    if run5.get("sourceDocumentAudit", {}).get("metadataSourceDisjointPrompts") != 10:
        errors.append("Run 5 metadata-source-disjoint slice must remain 10 prompts")
    if run5.get("evidenceIndex", {}).get("allTechnicalGatesPassed") is not True:
        errors.append("Run 5 evidence-index technical gate result must be preserved")
    if run5.get("evidenceIndex", {}).get("taskQualityGatePassed") is not False:
        errors.append("Run 5 task quality must not be inferred from technical gates")
    if run5.get("promotionEligible") is not False:
        errors.append("Run 5 must not be promotion eligible")

    for run_number, run in runs.items():
        if run.get("training", {}).get("productionReady") is not False:
            errors.append(f"Run {run_number} must remain not production ready")
    return errors


def validate_benchmark_audit(audit: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    if audit.get("schema") != "fresh-ai-run4-run5-benchmark-audit-v1":
        errors.append("unexpected benchmark audit schema")
    if audit.get("decision", {}).get("run4CandidateSelectionAllowed") is not False:
        errors.append("Run 4 candidate selection must remain disabled")
    if audit.get("decision", {}).get("run5CandidateSelectionAllowed") is not False:
        errors.append("Run 5 candidate selection must remain disabled")
    if audit.get("decision", {}).get("trainingRunAuthorizedByThisAudit") is not False:
        errors.append("benchmark audit must not authorize training")

    benchmark = audit.get("benchmark", {})
    if benchmark.get("sha256") != "5b032f54e6ce05bc00f2737829b1c8221174b8dfc371aaf461c47f1aee697c26":
        errors.append("shared benchmark SHA-256 changed")
    if benchmark.get("rows") != 224 or benchmark.get("uniqueReferenceAnswers") != 112:
        errors.append("shared benchmark must remain 224 rows / 112 unique answers")

    run4 = audit.get("run4", {})
    run4_overlap = run4.get("independentlyReproducedOverlap", {})
    if run4_overlap.get("exactReferenceOverlapWithTrain") != 112:
        errors.append("Run 4 train-answer overlap must remain 112")
    if run4_overlap.get("exactReferenceOverlapWithValidation") != 11:
        errors.append("Run 4 validation-answer overlap must remain 11")
    if run4_overlap.get("sharedSourceDocuments") != 24:
        errors.append("Run 4 source-document overlap must remain 24/24")

    run5 = audit.get("run5", {})
    run5_overlap = run5.get("independentlyReproducedOverlap", {})
    if run5_overlap.get("exactReferenceOverlapWithTrain") != 0:
        errors.append("Run 5 exact train-answer overlap must remain zero")
    if run5_overlap.get("exactReferenceOverlapWithValidation") != 0:
        errors.append("Run 5 exact validation-answer overlap must remain zero")
    if run5_overlap.get("sharedSourceDocuments") != 23:
        errors.append("Run 5 source-document overlap must remain 23/24")
    if run5_overlap.get("evaluationPromptsFromSharedSourceDocuments") != 214:
        errors.append("Run 5 shared-source prompt count must remain 214/224")
    if run5_overlap.get("metadataSourceDisjointPrompts") != 10:
        errors.append("Run 5 metadata-source-disjoint slice must remain 10 prompts")
    return errors


def main() -> int:
    errors = validate_audit(load_audit())
    errors.extend(validate_benchmark_audit(load_benchmark_audit()))
    if errors:
        for error in errors:
            print(f"FAIL: {error}")
        return 1
    print("Fresh AI historical and Run 4/5 benchmark audits: PASS (source caveats preserved; promotion disabled).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
