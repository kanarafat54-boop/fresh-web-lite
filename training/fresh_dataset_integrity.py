"""Deterministic split grouping and contamination checks for Fresh datasets."""
from __future__ import annotations

from collections import defaultdict
import hashlib
import json
import unicodedata


def normalize_text(value) -> str:
    if not isinstance(value, str) or not value.strip():
        return ""
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def near_duplicate_pairs(rows: list[dict], near_threshold: float = 0.90) -> list[tuple[int, int]]:
    """Return deterministic row-index pairs with same-field 5-gram Jaccard overlap."""
    if not 0 < near_threshold <= 1:
        raise ValueError("near_threshold must be in (0, 1]")
    pairs = set()
    for field in ("input", "target"):
        inverted = defaultdict(list)
        for index, row in enumerate(rows):
            value = normalize_text(row.get(field) if isinstance(row, dict) else None)
            if len(value) < 64:
                continue
            shingles = {value[i:i + 5] for i in range(len(value) - 4)}
            candidates = set()
            for shingle in shingles:
                candidates.update(inverted.get(shingle, ()))
            for other_index in sorted(candidates):
                other_value = normalize_text(rows[other_index].get(field))
                other_shingles = {other_value[i:i + 5] for i in range(len(other_value) - 4)}
                similarity = len(shingles & other_shingles) / len(shingles | other_shingles)
                if similarity >= near_threshold:
                    pairs.add((other_index, index))
            for shingle in shingles:
                inverted[shingle].append(index)
    return sorted(pairs)


def assign_splits(rows: list[dict]) -> tuple[dict[str, list[dict]], dict]:
    """Keep exact normalized prompt/answer overlaps in one deterministic split."""
    if len(rows) < 3:
        raise ValueError("at least three examples are required for train/validation/test splits")
    parents = list(range(len(rows)))

    def find(index):
        while parents[index] != index:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    def union(left, right):
        a, b = find(left), find(right)
        if a != b:
            parents[b] = a

    first_input, first_target, first_source_group = {}, {}, {}
    for index, row in enumerate(rows):
        metadata = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
        source_group = metadata.get("sourceGroupId") or metadata.get("sourceDocumentId")
        if isinstance(source_group, str) and source_group.strip():
            source_group = normalize_text(source_group)
            if source_group in first_source_group:
                union(index, first_source_group[source_group])
            else:
                first_source_group[source_group] = index
        input_key, target_key = normalize_text(row.get("input")), normalize_text(row.get("target"))
        if input_key:
            if input_key in first_input:
                union(index, first_input[input_key])
            if input_key in first_target:
                union(index, first_target[input_key])
            first_input.setdefault(input_key, index)
        if target_key:
            if target_key in first_target:
                union(index, first_target[target_key])
            if target_key in first_input:
                union(index, first_input[target_key])
            first_target.setdefault(target_key, index)

    for left, right in near_duplicate_pairs(rows):
        union(left, right)

    grouped = defaultdict(list)
    for index, row in enumerate(rows):
        grouped[find(index)].append(row)

    components = []
    for members in grouped.values():
        pins = set()
        for row in members:
            metadata = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
            if metadata.get("protectedSplit"):
                pins.add(metadata["protectedSplit"])
        if pins - {"test"}:
            raise ValueError("only protectedSplit='test' is supported")
        component_id = _digest("fresh-split-component-v1:" + "|".join(sorted(row["id"] for row in members)))
        components.append((component_id, sorted(members, key=lambda row: row["id"]), "test" in pins))

    if len(components) < 3:
        raise ValueError("fewer than three independent input/target groups remain after contamination grouping")

    total = len(rows)
    train_target = max(1, int(total * 0.8))
    ordered_components = sorted(components, key=lambda item: item[0])
    protected_components = [item for item in ordered_components if item[2]]
    unprotected_components = [item for item in ordered_components if not item[2]]
    if not protected_components:
        # Reserve one whole group for the test split before assigning train/validation.
        protected_components = [unprotected_components.pop()]
    if len(unprotected_components) < 2:
        raise ValueError("at least one train and one validation group must remain after protecting test data")

    splits = {"train": [], "validation": [], "test": []}
    for _, members, _ in protected_components:
        splits["test"].extend(members)
    train_count = 0
    for index, (_, members, _) in enumerate(unprotected_components):
        if train_count < train_target and index < len(unprotected_components) - 1:
            destination = "train"
            train_count += len(members)
        else:
            destination = "validation"
        splits[destination].extend(members)

    for name in splits:
        splits[name].sort(key=lambda row: row["id"])
    if any(not splits[name] for name in splits):
        raise ValueError("grouped dataset must contain non-empty train, validation, and test splits")
    return splits, audit_splits(splits)


def audit_splits(splits: dict[str, list[dict]], near_threshold: float = 0.90) -> dict:
    """Fail on cross-split exact or high-similarity input/target contamination."""
    split_names = ("train", "validation", "test")
    seen_ids = {}
    exact = []
    protected_violations = []
    source_groups = defaultdict(set)
    text_index = {"input": {}, "target": {}}
    all_text_index = {}
    near_duplicates = []

    for split_name in split_names:
        for row in splits.get(split_name, []):
            row_id = row.get("id")
            if not isinstance(row_id, str) or not row_id.strip():
                raise ValueError(f"{split_name} contains a missing example ID")
            if row_id in seen_ids:
                raise ValueError(f"duplicate example ID across splits: {row_id}")
            seen_ids[row_id] = split_name
            metadata = row.get("metadata") if isinstance(row.get("metadata"), dict) else {}
            if metadata.get("protectedSplit") == "test" and split_name != "test":
                protected_violations.append({"id": row_id, "actualSplit": split_name})
            group_id = metadata.get("sourceGroupId") or metadata.get("sourceDocumentId")
            if isinstance(group_id, str) and group_id.strip():
                source_groups[normalize_text(group_id)].add(split_name)

            for field in ("input", "target"):
                normalized = normalize_text(row.get(field))
                if not normalized:
                    continue
                previous = text_index[field].get(normalized)
                if previous and previous["split"] != split_name:
                    exact.append({
                        "field": field,
                        "firstId": previous["id"],
                        "firstSplit": previous["split"],
                        "secondId": row_id,
                        "secondSplit": split_name,
                    })
                else:
                    text_index[field].setdefault(normalized, {"id": row_id, "split": split_name})
                previous_any = all_text_index.get(normalized)
                if previous_any and previous_any["split"] != split_name and previous_any["field"] != field:
                    exact.append({
                        "field": "cross-field",
                        "firstId": previous_any["id"],
                        "firstSplit": previous_any["split"],
                        "secondId": row_id,
                        "secondSplit": split_name,
                    })
                else:
                    all_text_index.setdefault(normalized, {"id": row_id, "split": split_name, "field": field})

    # Character 5-gram Jaccard narrows candidates without a third-party dependency.
    # Short strings are covered by exact matching above; long near-duplicates are audited.
    for field in ("input", "target"):
        inverted = defaultdict(list)
        compared = set()
        for split_name in split_names:
            for row in splits.get(split_name, []):
                value = normalize_text(row.get(field))
                if len(value) < 64:
                    continue
                shingles = {value[i:i + 5] for i in range(len(value) - 4)}
                candidates = {}
                for shingle in shingles:
                    for item in inverted.get(shingle, []):
                        if item["split"] != split_name:
                            candidates[(item["split"], item["id"])] = item
                for (other_split, other_id), other_item in sorted(candidates.items()):
                    other_shingles = other_item["shingles"]
                    pair = tuple(sorted((row["id"], other_id)))
                    if pair in compared:
                        continue
                    compared.add(pair)
                    similarity = len(shingles & other_shingles) / len(shingles | other_shingles)
                    if similarity >= near_threshold:
                        near_duplicates.append({
                            "field": field,
                            "firstId": other_id,
                            "secondId": row["id"],
                            "similarity": round(similarity, 4),
                        })
                item = {"split": split_name, "id": row["id"], "shingles": shingles}
                for shingle in shingles:
                    inverted[shingle].append(item)

    overlaps = {
        group_id: sorted(names)
        for group_id, names in sorted(source_groups.items())
        if len(names) > 1
    }
    report = {
        "status": "pass",
        "exactLeakageCount": len(exact),
        "nearDuplicateCount": len(near_duplicates),
        "protectedTestViolationCount": len(protected_violations),
        "sourceGroupOverlapCount": len(overlaps),
        "sourceGroupOverlaps": overlaps,
        "exactLeakage": exact,
        "nearDuplicates": near_duplicates,
        "protectedTestViolations": protected_violations,
        "nearDuplicateMethod": "normalized-character-5gram-jaccard",
        "nearDuplicateThreshold": near_threshold,
    }
    if exact or near_duplicates or protected_violations or overlaps:
        report["status"] = "fail"
        error = ValueError(
            f"dataset contamination detected: exact={len(exact)}, near={len(near_duplicates)}, "
            f"protectedTest={len(protected_violations)}, sourceGroup={len(overlaps)}"
        )
        error.report = report
        raise error
    return report
