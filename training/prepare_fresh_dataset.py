"""Prepare a deterministic Fresh Unified dataset split with provenance and source-policy checks."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

REQUIRED = {"id", "input", "target", "metadata"}
REGISTRY = Path(__file__).with_name("fresh_corpus_authorizations.json")
TRANSFORMATION_VERSION = "fresh-dataset-lineage-v1"


def canonical_json(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest_text(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_registry() -> dict:
    registry = json.loads(REGISTRY.read_text(encoding="utf-8"))
    if registry.get("schema") != "fresh-corpus-authorization-registry-v1":
        raise ValueError("invalid corpus authorization registry schema")
    if registry.get("policy", {}).get("unknownIsBlocked") is not True:
        raise ValueError("unknown corpus sources must be blocked")
    if registry.get("policy", {}).get("trainingPermissionRequired") is not True:
        raise ValueError("training permission must be required")
    return {item["authorizationId"]: item for item in registry.get("sources", [])}


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--input", required=True)
    p.add_argument("--output", required=True)
    args = p.parse_args()
    src = Path(args.input)
    out = Path(args.output)
    registry = load_registry()
    rows = []
    seen = set()
    source_records = {}
    source_dataset_hash = hashlib.sha256(src.read_bytes()).hexdigest()
    for line_no, line in enumerate(src.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        row = json.loads(line)
        missing = REQUIRED - row.keys()
        if missing:
            raise ValueError(f"line {line_no}: missing {sorted(missing)}")
        if not isinstance(row["id"], str) or not row["id"].strip():
            raise ValueError(f"line {line_no}: example ID must be a non-empty string")
        if row["id"] in seen:
            raise ValueError(f"duplicate example id: {row['id']}")
        if not isinstance(row["input"], str) or not row["input"].strip() or not isinstance(row["target"], str) or not row["target"].strip():
            raise ValueError(f"line {line_no}: input and target must be non-empty strings")
        meta = row["metadata"]
        if not isinstance(meta, dict):
            raise ValueError(f"line {line_no}: metadata must be an object")
        for key in ("domain", "sourceType", "license"):
            if not meta.get(key):
                raise ValueError(f"line {line_no}: missing provenance {key}")
        authorization_id = meta.get("authorizationId")
        if not authorization_id and meta.get("sourceType") == "synthetic-starter" and meta.get("license") == "internal-synthetic":
            authorization_id = "fwl-internal-synthetic-v1"
        if not authorization_id:
            raise ValueError(f"line {line_no}: missing authorization record")
        source = registry.get(authorization_id)
        if not source or source.get("status") != "eligible":
            raise ValueError(f"line {line_no}: corpus source is not eligible")
        if source.get("trainingPermission") != "verified":
            raise ValueError(f"line {line_no}: training permission is not verified")
        if not source.get("evidenceRef"):
            raise ValueError(f"line {line_no}: source evidence is missing")
        if meta.get("license") != source.get("license"):
            raise ValueError(f"line {line_no}: license does not match authorization")
        seen.add(row["id"])
        rows.append(row)
        source_records[row["id"]] = {
            "sourceId": authorization_id,
            "sourceHash": digest_text(line.strip()),
            "exampleSha256": digest_text(canonical_json(row)),
        }
    if len(rows) < 10:
        raise ValueError("dataset is too small for the curriculum gate")

    rows.sort(key=lambda r: r["id"])
    n = len(rows)
    train_end = max(1, int(n * 0.8))
    valid_end = max(train_end + 1, int(n * 0.9)) if n > 1 else n
    splits = {
        "train": rows[:train_end],
        "validation": rows[train_end:valid_end],
        "test": rows[valid_end:],
    }
    if not splits["validation"] or not splits["test"]:
        raise ValueError("dataset must contain examples for validation and test")

    split_names = ("train", "validation", "test")
    split_counts = {name: len(splits[name]) for name in split_names}
    if sum(split_counts.values()) != len(rows):
        raise ValueError("split count mismatch: selected examples were lost or duplicated")

    lineage = {name: [] for name in split_names}
    split_hashes = {}
    for split_name in split_names:
        for row in splits[split_name]:
            lineage[split_name].append({
                "id": row["id"],
                **source_records[row["id"]],
                "sourceDatasetSha256": source_dataset_hash,
                "transformationVersion": TRANSFORMATION_VERSION,
                "split": split_name,
            })
        if len(lineage[split_name]) != split_counts[split_name]:
            raise ValueError(f"{split_name} lineage count does not match selected example count")
        split_hashes[split_name] = digest_text(
            "".join(canonical_json(row) + "\n" for row in splits[split_name])
        )

    lineage_ids = [item["id"] for name in split_names for item in lineage[name]]
    if len(lineage_ids) != len(rows) or set(lineage_ids) != seen or len(set(lineage_ids)) != len(lineage_ids):
        raise ValueError("lineage identity/count integrity check failed")
    selected_hash = digest_text("".join(canonical_json(row) + "\n" for row in rows))
    lineage_hash = digest_text(
        "".join(canonical_json(item) + "\n" for name in split_names for item in lineage[name])
    )

    manifest = {
        "schema": "fresh-unified-prepared-dataset-v1",
        "modelId": "fresh-unified-1",
        "sourceSha256": source_dataset_hash,
        "exampleCount": len(rows),
        "selectedExamplesSha256": selected_hash,
        "authorizationPolicy": "fresh-corpus-authorization-registry-v1",
        "splitPolicy": "deterministic-id-sort-80-10-10",
        "transformationVersion": TRANSFORMATION_VERSION,
        "splitCounts": split_counts,
        "splitSha256": split_hashes,
        "lineage": lineage,
        "lineageCount": len(lineage_ids),
        "lineageSha256": lineage_hash,
        "integrityVerified": True,
        "splits": splits,
        "productionReady": False,
        "note": "Starter synthetic corpus only; not sufficient for production training.",
    }
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Fresh dataset preparation: PASS ({len(rows)} examples)")
    print(f"sourceSha256={source_dataset_hash}")
    print(f"lineageSha256={lineage_hash}")
    print("authorizationPolicy=verified")
    print("productionReady=false")


if __name__ == "__main__":
    main()
