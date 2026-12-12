"""Fail-closed audit of held-out Fresh recall data against train and validation splits.

Run after the final mix is built and before tokenization/training. This checks answer,
question, and record identity; duplicate references are reported because they inflate
prompt-weighted scores without adding independent answer coverage.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

DOCS_PREFIX = re.compile(r'^Per docs/[^\s]+ \(.+?\), section ".*?": ', re.DOTALL)


def normalize_answer(value: str) -> str:
    if not isinstance(value, str):
        return ""
    value = DOCS_PREFIX.sub("", value)
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def read_jsonl(path: Path) -> list[dict]:
    opener = gzip.open if path.suffix == ".gz" else open
    rows = []
    with opener(path, "rt", encoding="utf-8") as handle:
        for line_no, line in enumerate(handle, 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"{path}:{line_no}: invalid JSON: {exc}") from exc
            if not isinstance(row, dict):
                raise ValueError(f"{path}:{line_no}: each JSONL row must be an object")
            rows.append(row)
    return rows


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _row_ids(rows: list[dict], split: str) -> tuple[list[str], list[str]]:
    ids, invalid = [], []
    for index, row in enumerate(rows, 1):
        value = row.get("id")
        if not isinstance(value, str) or not value.strip():
            invalid.append(f"{split}[{index}]: missing/non-string id")
        else:
            ids.append(value.strip())
    counts = Counter(ids)
    duplicates = sorted(key for key, count in counts.items() if count > 1)
    return ids, invalid + [f"{split}: duplicate id {value}" for value in duplicates]


def _source_groups(rows: list[dict]) -> tuple[set[str], int]:
    groups: set[str] = set()
    missing = 0
    for row in rows:
        metadata = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
        value = row.get("source") or metadata.get("source") or row.get("source_id") or metadata.get("source_id")
        if isinstance(value, str) and value.strip():
            groups.add(value.strip())
        else:
            missing += 1
    return groups, missing


def _contamination_flags(rows: list[dict], split: str) -> list[str]:
    flags = []
    keys = {"contaminated", "is_contaminated", "known_contamination", "leakage_detected"}
    for index, row in enumerate(rows, 1):
        metadata = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
        for key in keys:
            if row.get(key) is True or metadata.get(key) is True:
                flags.append(f"{split}[{index}]: {key}=true")
    return flags


def audit_rows(train_rows: list[dict], eval_rows: list[dict], validation_rows: list[dict] | None = None) -> dict:
    validation_rows = validation_rows or []
    train_ids, train_errors = _row_ids(train_rows, "train")
    eval_ids, eval_errors = _row_ids(eval_rows, "recall-eval")
    val_ids, val_errors = _row_ids(validation_rows, "validation")
    identity_errors = train_errors + eval_errors + val_errors
    identity_overlap = sorted((set(train_ids) & set(eval_ids)) | (set(val_ids) & set(eval_ids)) | (set(train_ids) & set(val_ids)))

    invalid_rows = []
    for split, rows, answer_key in (
        ("train", train_rows, "target"),
        ("recall-eval", eval_rows, "reference"),
        ("validation", validation_rows, "target"),
    ):
        for index, row in enumerate(rows, 1):
            if not isinstance(row.get("input"), str) or not row["input"].strip():
                invalid_rows.append(f"{split}[{index}]: missing/non-string input")
            answer = row.get(answer_key)
            if not isinstance(answer, str) or not answer.strip():
                # Recall fixtures may use target as their reference field.
                if not (split == "recall-eval" and isinstance(row.get("target"), str) and row["target"].strip()):
                    invalid_rows.append(f"{split}[{index}]: missing/non-string {answer_key}")

    train_answers = {normalize_answer(row.get("target", "")) for row in train_rows} - {""}
    eval_answers = [normalize_answer(row.get("reference", row.get("target", ""))) for row in eval_rows]
    eval_answers = [answer for answer in eval_answers if answer]
    answer_counts = Counter(eval_answers)
    duplicate_eval_answers = sorted(answer for answer, count in answer_counts.items() if count > 1)
    overlap = sorted(set(eval_answers) & train_answers)
    validation_answers = {normalize_answer(row.get("target", "")) for row in validation_rows} - {""}
    validation_overlap = sorted(set(eval_answers) & validation_answers)

    def norm_input(row: dict) -> str:
        return " ".join(unicodedata.normalize("NFKC", row.get("input", "")).casefold().split()) if isinstance(row.get("input"), str) else ""
    eval_inputs = {norm_input(row) for row in eval_rows} - {""}
    train_inputs = {norm_input(row) for row in train_rows} - {""}
    validation_inputs = {norm_input(row) for row in validation_rows} - {""}
    input_overlap = sorted(eval_inputs & (train_inputs | validation_inputs))
    contamination = _contamination_flags(train_rows, "train") + _contamination_flags(eval_rows, "recall-eval") + _contamination_flags(validation_rows, "validation")
    train_sources, train_source_missing = _source_groups(train_rows)
    eval_sources, eval_source_missing = _source_groups(eval_rows)
    validation_sources, validation_source_missing = _source_groups(validation_rows)
    source_audit_applicable = train_source_missing == 0 and eval_source_missing == 0 and validation_source_missing == 0
    source_overlap = sorted(eval_sources & (train_sources | validation_sources)) if source_audit_applicable else []

    return {
        "schema": "fresh-eval-integrity-audit-v2",
        "trainRows": len(train_rows),
        "validationRows": len(validation_rows),
        "evaluationPrompts": len(eval_rows),
        "uniqueEvaluationAnswers": len(set(eval_answers)),
        "duplicateEvaluationAnswerGroups": len(duplicate_eval_answers),
        "duplicateEvaluationPromptCount": sum(count - 1 for count in answer_counts.values() if count > 1),
        "uniqueTrainingAnswers": len(train_answers),
        "answerOverlapCount": len(overlap),
        "validationAnswerOverlapCount": len(validation_overlap),
        "questionOverlapCount": len(input_overlap),
        "evaluationRecordIdOverlapCount": len(identity_overlap),
        "sourceGroupAuditApplicable": source_audit_applicable,
        "sourceGroupOverlapCount": len(source_overlap),
        "sourceGroupOverlapSamples": source_overlap[:10],
        "sourceGroupMissingCount": train_source_missing + eval_source_missing + validation_source_missing,
        "invalidRowCount": len(invalid_rows),
        "identityErrorCount": len(identity_errors),
        "contaminationFlagCount": len(contamination),
        "answerOverlapSamples": overlap[:5],
        "questionOverlapSamples": input_overlap[:5],
        "validationAnswerOverlapSamples": validation_overlap[:5],
        "duplicateEvaluationAnswerSamples": duplicate_eval_answers[:5],
        "evaluationRecordIdOverlapSamples": identity_overlap[:5],
        "invalidRowSamples": invalid_rows[:10],
        "identityErrorSamples": identity_errors[:10],
        "contaminationFlagSamples": contamination[:10],
        "passed": not (overlap or validation_overlap or input_overlap or identity_overlap or source_overlap or invalid_rows or identity_errors or contamination or duplicate_eval_answers),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--train", required=True, help="Final training JSONL or JSONL.GZ")
    parser.add_argument("--recall-eval", required=True, help="Held-out recall JSONL")
    parser.add_argument("--validation", default=None, help="Optional final validation JSONL or JSONL.GZ")
    parser.add_argument("--out", default=None, help="Optional JSON report path")
    args = parser.parse_args()
    train_path, eval_path = Path(args.train), Path(args.recall_eval)
    validation_path = Path(args.validation) if args.validation else None
    train_rows, eval_rows = read_jsonl(train_path), read_jsonl(eval_path)
    validation_rows = read_jsonl(validation_path) if validation_path else []
    report = audit_rows(train_rows, eval_rows, validation_rows)
    report.update({
        "trainSha256": sha256_file(train_path),
        "recallEvalSha256": sha256_file(eval_path),
        "trainPath": str(train_path),
        "recallEvalPath": str(eval_path),
    })
    if validation_path:
        report["validationSha256"] = sha256_file(validation_path)
        report["validationPath"] = str(validation_path)
    rendered = json.dumps(report, indent=2, ensure_ascii=False)
    if args.out:
        output = Path(args.out)
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(rendered + "\n", encoding="utf-8")
    print(rendered)
    if not report["passed"]:
        raise SystemExit("FRESH EVAL INTEGRITY AUDIT FAILED: repair overlaps, duplicate answer groups, invalid rows, or contamination flags before training")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
