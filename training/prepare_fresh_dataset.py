"""Prepare a deterministic Fresh Unified dataset with provenance and contamination checks."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path

from fresh_dataset_integrity import assign_splits, audit_splits

REQUIRED = {"id", "input", "target", "metadata"}
REGISTRY = Path(__file__).with_name("fresh_corpus_authorizations.json")
SPLITS = ("train", "validation", "test")
TRANSFORMATION_VERSION = "fresh-dataset-lineage-v1"


def canonical_json(value) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def sha256(path: Path) -> str:
    return digest_text(path.read_text(encoding="utf-8"))


def load_registry() -> dict:
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    if registry.get("schema") != "fresh-corpus-authorization-registry-v1":
        raise ValueError("invalid corpus authorization registry schema")
    if registry.get("policy", {}).get("unknownIsBlocked") is not True:
        raise ValueError("unknown corpus sources must be blocked")
    if registry.get("policy", {}).get("trainingPermissionRequired") is not True:
        raise ValueError("training permission must be required")
    return {item["authorizationId"]: item for item in registry.get("sources", [])}


def _source_id(row: dict) -> str:
    metadata = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
    authorization_id = metadata.get("authorizationId")
    if not authorization_id and metadata.get("sourceType") == "synthetic-starter" and metadata.get("license") == "internal-synthetic":
        authorization_id = "fwl-internal-synthetic-v1"
    if not isinstance(authorization_id, str) or not authorization_id:
        raise ValueError("missing authorization record")
    return authorization_id


def verify_manifest(manifest: dict) -> bool:
    if not isinstance(manifest, dict) or manifest.get("schema") != "fresh-unified-prepared-dataset-v1":
        raise ValueError("invalid prepared dataset manifest")
    splits = manifest.get("splits")
    lineage = manifest.get("lineage")
    split_counts = manifest.get("splitCounts")
    if not isinstance(splits, dict) or not isinstance(lineage, dict) or not isinstance(split_counts, dict):
        raise ValueError("prepared dataset split and lineage records are required")
    source_sha = manifest.get("sourceSha256")
    if not isinstance(source_sha, str) or not re.fullmatch(r"[0-9a-f]{64}", source_sha):
        raise ValueError("source dataset hash is invalid")
    total = 0
    lineage_total = 0
    for split_name in SPLITS:
        rows = splits.get(split_name)
        records = lineage.get(split_name)
        if not isinstance(rows, list) or not isinstance(records, list):
            raise ValueError("prepared dataset split counts are invalid")
        if split_counts.get(split_name) != len(rows):
            raise ValueError("split counts do not match prepared dataset rows")
        if len(records) != len(rows):
            raise ValueError("lineage counts do not match prepared dataset rows")
        for row, record in zip(rows, records):
            if not isinstance(row, dict) or not isinstance(record, dict):
                raise ValueError("dataset row and lineage record must be objects")
            if record.get("id") != row.get("id") or record.get("split") != split_name:
                raise ValueError("lineage identity or split mismatch")
            if record.get("sourceDatasetSha256") != source_sha:
                raise ValueError("source dataset hash mismatch")
            if record.get("transformationVersion") != TRANSFORMATION_VERSION:
                raise ValueError("lineage transformation version mismatch")
            if record.get("sourceId") != _source_id(row):
                raise ValueError("lineage source authorization mismatch")
            if not isinstance(record.get("sourceHash"), str) or not re.fullmatch(r"[0-9a-f]{64}", record["sourceHash"]):
                raise ValueError("source row hash is invalid")
            if record.get("exampleSha256") != digest_text(canonical_json(row)):
                raise ValueError("example hash mismatch")
            total += 1
            lineage_total += 1
    if manifest.get("exampleCount") != total:
        raise ValueError("example count does not match prepared dataset rows")
    if manifest.get("lineageCount") != lineage_total:
        raise ValueError("lineage count does not match prepared dataset rows")
    if sum(split_counts.values()) != total:
        raise ValueError("split counts do not sum to example count")
    if manifest.get("integrityVerified") is not True:
        raise ValueError("prepared dataset integrity has not been verified")
    audit_splits(splits)
    return True


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    args = parser.parse_args()
    source_path = Path(args.input)
    output_path = Path(args.output)
    registry = load_registry()
    raw_text = source_path.read_text(encoding="utf-8")
    rows = []
    source_hashes = {}
    seen = set()
    for line_number, line in enumerate(raw_text.splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as error:
            raise ValueError(f"line {line_number}: invalid JSON") from error
        if not isinstance(row, dict):
            raise ValueError(f"line {line_number}: each example must be an object")
        missing = REQUIRED - row.keys()
        if missing:
            raise ValueError(f"line {line_number}: missing {sorted(missing)}")
        example_id = row.get("id")
        if not isinstance(example_id, str) or not example_id.strip():
            raise ValueError(f"line {line_number}: ID must be a non-empty string")
        if example_id in seen:
            raise ValueError(f"duplicate example id: {example_id}")
        if not isinstance(row.get("input"), str) or not row["input"].strip():
            raise ValueError(f"line {line_number}: input must be a non-empty string")
        if not isinstance(row.get("target"), str) or not row["target"].strip():
            raise ValueError(f"line {line_number}: target must be a non-empty string")
        metadata = row.get("metadata")
        if not isinstance(metadata, dict):
            raise ValueError(f"line {line_number}: metadata must be an object")
        for key in ("domain", "sourceType", "license"):
            if not metadata.get(key):
                raise ValueError(f"line {line_number}: missing provenance {key}")
        authorization_id = _source_id(row)
        source = registry.get(authorization_id)
        if not source or source.get("status") != "eligible":
            raise ValueError(f"line {line_number}: corpus source is not eligible")
        if source.get("trainingPermission") != "verified":
            raise ValueError(f"line {line_number}: training permission is not verified")
        if not source.get("evidenceRef"):
            raise ValueError(f"line {line_number}: source evidence is missing")
        seen.add(example_id)
        rows.append(row)
        source_hashes[example_id] = digest_text(line.strip())
    if len(rows) < 10:
        raise ValueError("dataset is too small for the curriculum gate")

    rows.sort(key=lambda row: row["id"])
    source_sha = digest_text(raw_text)
    splits, integrity_report = assign_splits(rows)
    split_counts = {name: len(splits[name]) for name in SPLITS}
    lineage = {
        name: [
            {
                "id": row["id"],
                "sourceId": _source_id(row),
                "split": name,
                "sourceHash": source_hashes[row["id"]],
                "exampleSha256": digest_text(canonical_json(row)),
                "sourceDatasetSha256": source_sha,
                "transformationVersion": TRANSFORMATION_VERSION,
            }
            for row in splits[name]
        ]
        for name in SPLITS
    }
    manifest = {
        "schema": "fresh-unified-prepared-dataset-v1",
        "modelId": "fresh-unified-1",
        "sourceSha256": source_sha,
        "exampleCount": len(rows),
        "lineageCount": sum(split_counts.values()),
        "splitCounts": split_counts,
        "splitPolicy": "grouped-input-target-source-v1",
        "transformationVersion": TRANSFORMATION_VERSION,
        "integrityVerified": True,
        "integrityReport": integrity_report,
        "splits": splits,
        "lineage": lineage,
        "productionReady": False,
        "note": "Prepared dataset is provenance-checked and contamination-audited; it is not authorization to train or promote a model.",
    }
    verify_manifest(manifest)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Fresh dataset preparation: PASS ({len(rows)} examples)")
    print(f"sourceSha256={source_sha}")
    print("integrityVerified=true")
    print("productionReady=false")


if __name__ == "__main__":
    main()
