"""Build the Fresh Unified training mix from a recipe.

Every row must pass the corpus authorization registry. Missing optional sources are skipped
(listed in the manifest); missing required sources are an error. Output is deterministic
for a given recipe + inputs: train/validation JSONL.gz plus a manifest with counts and hashes.

Validation assignment groups normalized inputs, targets, cross-field matches, and source-document identity.
This prevents related examples and chunks from the same source from leaking across train/validation.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import random
import unicodedata
from pathlib import Path

from fresh_corpus_policy import load_authorization_registry, validate_row_authorization
from fresh_dataset_integrity import audit_splits, near_duplicate_pairs


def read_rows(path: Path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8") as fh:
        for line_no, line in enumerate(fh, 1):
            if line.strip():
                yield line_no, json.loads(line)


def normalized_text(value) -> str:
    if isinstance(value, str) and value.strip():
        return " ".join(unicodedata.normalize("NFKC", value).casefold().split())
    return ""


def normalized_target(row: dict) -> str:
    return normalized_text(row.get("target"))


def is_validation(group_key: str, fraction: float) -> bool:
    return int(hashlib.sha256(group_key.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF < fraction


def build(recipe: dict, root: Path, registry: dict) -> tuple[list[dict], list[dict], dict]:
    train: list[dict] = []
    val: list[dict] = []
    report: dict = {"sources": {}, "skipped": []}
    seen: dict[str, str] = {}
    entries: list[tuple[dict, int, str]] = []
    report["protectedTestRowsExcluded"] = 0
    fraction = recipe.get("validationFraction", 0.25)
    if not isinstance(fraction, (int, float)) or not 0 < fraction < 1:
        raise ValueError("validationFraction must be between zero and one")
    for src in recipe["sources"]:
        path = root / src["path"]
        if not path.exists():
            if src.get("optional"):
                report["skipped"].append({"id": src["id"], "reason": "file not present"})
                continue
            raise FileNotFoundError(f"required source missing: {src['path']}")
        kept = 0
        repeat = src.get("repeat", 1)
        if not isinstance(repeat, int) or repeat < 1 or repeat > 20:
            raise ValueError(f"source {src['id']} repeat must be an integer from 1 to 20")
        for line_no, row in read_rows(path):
            if src.get("maxRows") and kept >= src["maxRows"]:
                break
            validate_row_authorization(row, registry, line_no)
            metadata = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
            protected_split = metadata.get("protectedSplit")
            if protected_split not in (None, "test"):
                raise ValueError(f"line {line_no}: only protectedSplit='test' is supported")
            if protected_split == "test":
                report["protectedTestRowsExcluded"] += 1
                continue
            row_id = row.get("id")
            if not isinstance(row_id, str) or not row_id.strip():
                raise ValueError(f"line {line_no}: example ID must be a non-empty string")
            row_digest = hashlib.sha256(json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")).hexdigest()
            if row_id in seen:
                if seen[row_id] != row_digest:
                    raise ValueError(f"conflicting duplicate example ID: {row_id}")
                continue
            seen[row_id] = row_digest
            kept += 1
            entries.append((row, repeat, src["id"]))
        report["sources"][src["id"]] = {"uniqueRows": kept, "repeat": repeat}

    if len(entries) < 2:
        raise ValueError("at least two independent examples are required for train/validation splitting")
    parents = list(range(len(entries)))

    def find(index: int) -> int:
        while parents[index] != index:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    def union(left: int, right: int) -> None:
        a, b = find(left), find(right)
        if a != b:
            parents[b] = a

    first_text: dict[str, int] = {}
    first_source_group: dict[tuple[str, str], int] = {}
    for index, (row, _, _) in enumerate(entries):
        for field in ("input", "target"):
            value = normalized_text(row.get(field))
            if value:
                if value in first_text:
                    union(index, first_text[value])
                else:
                    first_text[value] = index
        metadata = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
        source_group_ids = {
            ("sourceGroupId", value)
            for value in (normalized_text(metadata.get("sourceGroupId")),)
            if value
        } | {
            ("sourceDocumentId", value)
            for value in (normalized_text(metadata.get("sourceDocumentId")),)
            if value
        }
        for source_group in sorted(source_group_ids):
            if source_group in first_source_group:
                union(index, first_source_group[source_group])
            else:
                first_source_group[source_group] = index

    near_pairs = near_duplicate_pairs([row for row, _, _ in entries])
    for left, right, _field, _similarity in near_pairs:
        union(left, right)

    grouped: dict[int, list[int]] = {}
    for index in range(len(entries)):
        grouped.setdefault(find(index), []).append(index)
    components = []
    for members in grouped.values():
        ids = sorted(entries[index][0]["id"] for index in members)
        key = hashlib.sha256(("fresh-training-split-v2:" + "|".join(ids)).encode("utf-8")).hexdigest()
        components.append((key, members))
    components.sort(key=lambda item: item[0])
    if len(components) < 2:
        raise ValueError("fewer than two independent input/target/source groups remain after contamination grouping")
    validation_flags = [is_validation(key, fraction) for key, _ in components]
    if not any(validation_flags):
        validation_flags[-1] = True
    if all(validation_flags):
        validation_flags[0] = False
    train_unique: list[tuple[dict, int]] = []
    val_unique: list[dict] = []
    for (_, members), validation in zip(components, validation_flags):
        for index in members:
            row, repeat_count, _source_id = entries[index]
            if validation:
                val_unique.append(row)
            else:
                train_unique.append((row, repeat_count))

    integrity_report = audit_splits({
        "train": [row for row, _ in train_unique],
        "validation": val_unique,
        "test": [],
    }, precomputed_near_duplicates=[
        (entries[left][0]["id"], entries[right][0]["id"], field, similarity)
        for left, right, field, similarity in near_pairs
    ])
    for row, repeat_count in train_unique:
        train.extend([row] * repeat_count)
    val.extend(val_unique)

    rnd = random.Random(recipe["seed"])
    rnd.shuffle(train)
    rnd.shuffle(val)
    report["splitGrouping"] = "normalized-input-target-source-v2"
    report["splitGroupCount"] = len(components)
    report["sourceGroupCount"] = len(first_source_group)
    report["sourceGroupOverlapCount"] = integrity_report["sourceGroupOverlapCount"]
    report["integrityReport"] = integrity_report
    return train, val, report

def write_gz(path: Path, rows: list[dict]) -> str:
    data = "".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows).encode("utf-8")
    with gzip.GzipFile(filename="", mode="wb", fileobj=path.open("wb"), mtime=0) as fh:
        fh.write(data)
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--recipe", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--root", default=".")
    args = ap.parse_args()
    recipe = json.loads(Path(args.recipe).read_text(encoding="utf-8"))
    train, val, report = build(recipe, Path(args.root), load_authorization_registry())
    out = Path(args.out_dir)
    out.mkdir(parents=True, exist_ok=True)
    manifest = {"schema": "fresh-training-mix-manifest-v1", "recipe": args.recipe, "seed": recipe["seed"],
                "trainRows": len(train), "validationRows": len(val), **report,
                "trainSha256": write_gz(out / "train.jsonl.gz", train),
                "validationSha256": write_gz(out / "validation.jsonl.gz", val),
                "productionTrainingEligible": False,
                "note": "Built from authorized sources. Promotion to production training is a separate explicit owner step."}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
