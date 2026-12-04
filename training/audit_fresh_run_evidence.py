"""Deterministic consistency checks for the source-backed Fresh AI run audit."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

AUDIT_PATH = Path(__file__).resolve().parent / "runs" / "fresh-unified-1-runs-2-9-audit-v1.json"


def load_audit(path: Path = AUDIT_PATH) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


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

    run5 = runs.get(5, {})
    evaluation5 = run5.get("evaluation", {})
    if evaluation5.get("questions") != 224 or evaluation5.get("passRate") != 0:
        errors.append("Run 5 recall report must remain recorded as 0/224")
    if run5.get("dataHygiene", {}).get("exactOverlapAudit") != "reported-pass":
        errors.append("Run 5 exact-overlap result must be labelled as source-reported")
    if run5.get("dataHygiene", {}).get("independentlyReproducedInThisAudit") is not False:
        errors.append("Run 5 overlap audit must not be described as independently reproduced")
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


def main() -> int:
    audit = load_audit()
    errors = validate_audit(audit)
    if errors:
        for error in errors:
            print(f"FAIL: {error}")
        return 1
    print("Fresh AI historical evidence audit: PASS (source caveats preserved; promotion disabled).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
