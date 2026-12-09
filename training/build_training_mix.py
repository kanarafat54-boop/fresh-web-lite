"""Build the Fresh Unified training mix from a recipe.

Every row must pass the corpus authorization registry. Missing optional sources are skipped
(listed in the manifest); missing required sources are an error. Output is deterministic
for a given recipe + inputs: train/validation JSONL.gz plus a manifest with counts and hashes.

Split groups are connected components over normalized inputs AND normalized targets. This
keeps every label for the same prompt together while also keeping paraphrased prompts with
the same answer together, preventing either kind of leakage across train/validation.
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


def read_rows(path: Path):
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8") as fh:
        for line_no, line in enumerate(fh, 1):
            if line.strip():
                yield line_no, json.loads(line)


def normalize_text(value) -> str:
    if isinstance(value, str) and value.strip():
        return " ".join(unicodedata.normalize("NFKC", value).casefold().split())
    return ""


def normalized_input(row: dict) -> str:
    return normalize_text(row.get("input"))


def normalized_target(row: dict) -> str:
    return normalize_text(row.get("target"))


def _component_group_keys(rows: list[dict]) -> list[str]:
    """Return deterministic group hashes; rows sharing input OR target are joined."""
    parents = list(range(len(rows)))

    def find(index: int) -> int:
        while parents[index] != index:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    def union(left: int, right: int) -> None:
        root_left, root_right = find(left), find(right)
        if root_left != root_right:
            parents[root_right] = root_left

    first_by_input: dict[str, int] = {}
    first_by_target: dict[str, int] = {}
    for index, row in enumerate(rows):
        input_key = normalized_input(row)
        target_key = normalized_target(row)
        if input_key:
            if input_key in first_by_input:
                union(index, first_by_input[input_key])
            else:
                first_by_input[input_key] = index
        if target_key:
            if target_key in first_by_target:
                union(index, first_by_target[target_key])
            else:
                first_by_target[target_key] = index

    members: dict[int, list[str]] = {}
    for index, row in enumerate(rows):
        pair = json.dumps(
            [normalized_input(row), normalized_target(row)],
            ensure_ascii=False,
            separators=(",", ":"),
        )
        members.setdefault(find(index), []).append(pair)

    hashes_by_root = {
        root: hashlib.sha256(
            ("input-target-component-v1:" + "\n".join(sorted(pairs))).encode("utf-8")
        ).hexdigest()
        for root, pairs in members.items()
    }
    return [hashes_by_root[find(index)] for index in range(len(rows))]


def is_validation(group_key: str, fraction: float) -> bool:
    return int(hashlib.sha256(group_key.encode()).hexdigest()[:8], 16) / 0xFFFFFFFF < fraction


def build(recipe: dict, root: Path, registry: dict) -> tuple[list[dict], list[dict], dict]:
    rows: list[dict] = []
    repeat_counts: list[int] = []
    report: dict = {"sources": {}, "skipped": [], "duplicateRowsSkipped": 0}
    seen: dict[str, str] = {}
    for src in recipe["sources"]:
        path = root / src["path"]
        if not path.exists():
            if src.get("optional"):
                report["skipped"].append({"id": src["id"], "reason": "file not present"})
                continue
            raise FileNotFoundError(f"required source missing: {src['path']}")
        kept = 0
        for line_no, row in read_rows(path):
            if src.get("maxRows") and kept >= src["maxRows"]:
                break
            validate_row_authorization(row, registry, line_no)  # fail closed
            row_id = row.get("id")
            if not isinstance(row_id, str) or not row_id.strip():
                raise ValueError(f"line {line_no}: missing example ID")
            canonical = json.dumps(row, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
            if row_id in seen:
                if seen[row_id] != canonical:
                    raise ValueError(
                        f"conflicting duplicate example ID {row_id!r}; refusing to silently drop a potentially distinct label"
                    )
                report["duplicateRowsSkipped"] += 1
                report["skipped"].append({"id": row_id, "reason": "exact duplicate ID and content"})
                continue
            seen[row_id] = canonical
            rows.append(row)
            repeat_counts.append(max(1, int(src.get("repeat", 1))))
            kept += 1
        report["sources"][src["id"]] = {"uniqueRows": kept, "repeat": src.get("repeat", 1)}

    if not rows:
        raise ValueError("training mix is empty")

    input_labels: dict[str, set[str]] = {}
    input_row_counts: dict[str, int] = {}
    for row in rows:
        input_key = normalized_input(row)
        if input_key:
            input_labels.setdefault(input_key, set()).add(normalized_target(row))
            input_row_counts[input_key] = input_row_counts.get(input_key, 0) + 1
    multi_label_inputs = {key for key, labels in input_labels.items() if len(labels) > 1}
    report["labelIntegrityPolicy"] = "preserve-distinct-targets-per-normalized-input-v1"
    report["multiLabelInputCount"] = len(multi_label_inputs)
    report["multiLabelExampleCount"] = sum(input_row_counts[key] for key in multi_label_inputs)

    group_keys = _component_group_keys(rows)
    train: list[dict] = []
    val: list[dict] = []
    split_groups: set[str] = set()
    for row, group_key, copies in zip(rows, group_keys, repeat_counts):
        split_groups.add(group_key)
        target = val if is_validation(group_key, recipe["validationFraction"]) else train
        target.extend([row] * (1 if target is val else copies))

    rnd = random.Random(recipe["seed"])
    rnd.shuffle(train)
    rnd.shuffle(val)
    report["splitGrouping"] = "connected-normalized-input-target-components-sha256-v1"
    report["splitGroupCount"] = len(split_groups)
    report["uniqueExampleCount"] = len(rows)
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
