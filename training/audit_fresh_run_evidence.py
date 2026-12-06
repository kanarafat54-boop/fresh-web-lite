"""Deterministic consistency checks for the source-backed Fresh AI run audits."""
from __future__ import annotations

from pathlib import Path
from typing import Any

try:
    from training.strict_json import strict_json_loads
except ModuleNotFoundError:  # direct execution: python training/audit_fresh_run_evidence.py
    from strict_json import strict_json_loads

ROOT = Path(__file__).resolve().parent
AUDIT_PATH = ROOT / "runs" / "fresh-unified-1-runs-2-9-audit-v1.json"
BENCHMARK_AUDIT_PATH = ROOT / "runs" / "fresh-unified-1-run4-run5-benchmark-audit-v1.json"


def _load(path: Path) -> dict[str, Any]:
    value = strict_json_loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError(f"{path.name} must contain a JSON object")
    return value


def load_audit(path: Path = AUDIT_PATH) -> dict[str, Any]:
    return _load(path)


def load_benchmark_audit(path: Path = BENCHMARK_AUDIT_PATH) -> dict[str, Any]:
    return _load(path)


def _is_object(value: Any) -> bool:
    return isinstance(value, dict)


def _exact_number(value: Any, expected: int | float) -> bool:
    return type(value) is int and value == expected


def validate_audit(audit: Any) -> list[str]:
    errors: list[str] = []
    if not _is_object(audit):
        return ["audit document must be a JSON object"]
    if audit.get("schema") != "fresh-ai-run-evidence-audit-v1":
        errors.append("unexpected audit schema")
    policy = audit.get("policy")
    if not _is_object(policy):
        errors.append("policy must be an object")
        policy = {}
    if policy.get("promotionAllowed") is not False:
        errors.append("promotion must remain disabled")
    if policy.get("runtimeSwitchAllowed") is not False:
        errors.append("runtime switching must remain disabled")

    raw_runs = audit.get("runs")
    if not isinstance(raw_runs, list):
        errors.append("runs must be an array")
        raw_runs = []
    runs: dict[int, dict[str, Any]] = {}
    for index, item in enumerate(raw_runs):
        if not _is_object(item):
            errors.append(f"runs[{index}] must be an object")
            continue
        run_number = item.get("run")
        if type(run_number) is not int:
            errors.append(f"runs[{index}].run must be an exact integer")
            continue
        if run_number in runs:
            errors.append(f"duplicate run number: {run_number}")
        runs[run_number] = item
    if set(runs) != {2, 4, 5}:
        errors.append("historical audit must contain exactly Runs 2, 4 and 5")

    run2 = runs.get(2, {})
    run2_training = run2.get("training", {})
    if not _is_object(run2_training):
        errors.append("Run 2 training must be an object")
        run2_training = {}
    if not _exact_number(run2_training.get("tokensSeen"), 0):
        errors.append("Run 2 tokensSeen must be exact integer zero")
    if run2_training.get("finalTrainLoss") is not None or run2_training.get("rawFinalTrainLoss") != "NaN":
        errors.append("Run 2 non-finite loss must remain represented as null plus raw NaN")
    if run2.get("promotionEligible") is not False:
        errors.append("Run 2 must not be promotion eligible")

    run4 = runs.get(4, {})
    run4_eval = run4.get("evaluation", {})
    run4_overlap = run4.get("independentlyReproducedDataHygiene", {})
    if not _is_object(run4_eval): run4_eval = {}
    if not _is_object(run4_overlap): run4_overlap = {}
    if run4_eval.get("label") != "run4-leaky-reference":
        errors.append("Run 4 must retain its leaky-reference label")
    if run4.get("promotionEligible") is not False:
        errors.append("Run 4 must not be promotion eligible")
    for field, expected in (("exactReferenceAnswerOverlapWithTrain", 112), ("exactReferenceAnswerOverlapWithValidation", 11)):
        if not _exact_number(run4_overlap.get(field), expected):
            errors.append(f"Run 4 {field} must remain {expected}")

    run5 = runs.get(5, {})
    evaluation5 = run5.get("evaluation", {})
    if not _is_object(evaluation5): evaluation5 = {}
    if not _exact_number(evaluation5.get("questions"), 224) or not (type(evaluation5.get("passRate")) is int and evaluation5.get("passRate") == 0 or type(evaluation5.get("passRate")) is float and evaluation5.get("passRate") == 0.0):
        errors.append("Run 5 recall report must remain recorded as 0/224")
    hygiene5 = run5.get("dataHygiene", {})
    if not _is_object(hygiene5): hygiene5 = {}
    if hygiene5.get("exactOverlapAudit") != "independently-reproduced-pass":
        errors.append("Run 5 exact-overlap result must be independently reproduced")
    if hygiene5.get("independentlyReproducedInThisAudit") is not True:
        errors.append("Run 5 exact-overlap audit must be marked independently reproduced")
    source5 = run5.get("sourceDocumentAudit", {})
    evidence5 = run5.get("evidenceIndex", {})
    if not _is_object(source5): source5 = {}
    if not _is_object(evidence5): evidence5 = {}
    for field, expected in (("sharedSourceDocuments", 23), ("metadataSourceDisjointPrompts", 10)):
        if not _exact_number(source5.get(field), expected):
            errors.append(f"Run 5 {field} must remain {expected}")
    if evidence5.get("allTechnicalGatesPassed") is not True:
        errors.append("Run 5 evidence-index technical gate result must be preserved")
    if evidence5.get("taskQualityGatePassed") is not False:
        errors.append("Run 5 task quality must not be inferred from technical gates")
    if run5.get("promotionEligible") is not False:
        errors.append("Run 5 must not be promotion eligible")

    for run_number, run in runs.items():
        training = run.get("training", {})
        if not _is_object(training) or training.get("productionReady") is not False:
            errors.append(f"Run {run_number} must remain not production ready")
    return errors


def validate_benchmark_audit(audit: Any) -> list[str]:
    errors: list[str] = []
    if not _is_object(audit):
        return ["benchmark audit document must be a JSON object"]
    if audit.get("schema") != "fresh-ai-run4-run5-benchmark-audit-v1":
        errors.append("unexpected benchmark audit schema")
    decision = audit.get("decision")
    benchmark = audit.get("benchmark")
    if not _is_object(decision): errors.append("decision must be an object"); decision = {}
    if not _is_object(benchmark): errors.append("benchmark must be an object"); benchmark = {}
    for field in ("run4CandidateSelectionAllowed", "run5CandidateSelectionAllowed", "trainingRunAuthorizedByThisAudit"):
        if decision.get(field) is not False:
            errors.append(f"decision.{field} must remain false")
    if benchmark.get("sha256") != "5b032f54e6ce05bc00f2737829b1c8221174b8dfc371aaf461c47f1aee697c26":
        errors.append("shared benchmark SHA-256 changed")
    if not _exact_number(benchmark.get("rows"), 224) or not _exact_number(benchmark.get("uniqueReferenceAnswers"), 112):
        errors.append("shared benchmark must remain 224 rows / 112 unique answers")

    for run_name, expected in (("run4", {"exactReferenceOverlapWithTrain": 112, "exactReferenceOverlapWithValidation": 11, "sharedSourceDocuments": 24}), ("run5", {"exactReferenceOverlapWithTrain": 0, "exactReferenceOverlapWithValidation": 0, "sharedSourceDocuments": 23, "evaluationPromptsFromSharedSourceDocuments": 214, "metadataSourceDisjointPrompts": 10})):
        run = audit.get(run_name)
        if not _is_object(run):
            errors.append(f"{run_name} must be an object")
            continue
        overlap = run.get("independentlyReproducedOverlap")
        if not _is_object(overlap):
            errors.append(f"{run_name}.independentlyReproducedOverlap must be an object")
            continue
        for field, value in expected.items():
            if not _exact_number(overlap.get(field), value):
                errors.append(f"{run_name}.{field} must remain {value}")
    return errors


def main() -> int:
    try:
        errors = validate_audit(load_audit())
        errors.extend(validate_benchmark_audit(load_benchmark_audit()))
    except (OSError, UnicodeError, ValueError) as exc:
        print(f"FAIL: unable to load historical audit JSON safely: {exc}")
        return 1
    if errors:
        for error in errors:
            print(f"FAIL: {error}")
        return 1
    print("Fresh AI historical and Run 4/5 benchmark audits: PASS (source caveats preserved; promotion disabled).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
