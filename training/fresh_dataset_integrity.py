"""Deterministic split grouping and contamination checks for Fresh datasets."""
from __future__ import annotations

from collections import defaultdict
import hashlib
import json
import math
import unicodedata


def normalize_text(value) -> str:
    if not isinstance(value, str) or not value.strip():
        return ""
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def near_duplicate_pairs(rows: list[dict], near_threshold: float = 0.90) -> list[tuple[int, int, str, float]]:
    """Return deterministic row-index pairs with same-field 5-gram Jaccard overlap."""
    if not 0 < near_threshold <= 1:
        raise ValueError("near_threshold must be in (0, 1]")
    pairs = set()
    for field in ("input", "target"):
        shingle_sets = {}
        frequencies = defaultdict(int)
        for index, row in enumerate(rows):
            value = normalize_text(row.get(field) if isinstance(row, dict) else None)
            if len(value) < 64:
                continue
            shingles = {value[i:i + 5] for i in range(len(value) - 4)}
            shingle_sets[index] = shingles
            for shingle in shingles:
                frequencies[shingle] += 1

        # Prefix filtering keeps exact Jaccard verification while avoiding comparisons
        # against every row that happens to share a common character shingle.
        prefix_index = defaultdict(list)
        ordered_rows = sorted(shingle_sets, key=lambda index: (len(shingle_sets[index]), index))
        for index in ordered_rows:
            shingles = shingle_sets[index]
            prefix_length = max(1, len(shingles) - math.ceil(near_threshold * len(shingles)) + 1)
            prefix = sorted(shingles, key=lambda shingle: (frequencies[shingle], shingle))[:prefix_length]
            candidates = set()
            for shingle in prefix:
                candidates.update(prefix_index.get(shingle, ()))
            for other_index in sorted(candidates):
                other_shingles = shingle_sets[other_index]
                smaller, larger = sorted((len(shingles), len(other_shingles)))
                if smaller / larger < near_threshold:
                    continue
                intersection = len(shingles & other_shingles)
                similarity = intersection / (len(shingles) + len(other_shingles) - intersection)
                if similarity >= near_threshold:
                    left, right = sorted((other_index, index))
                    pairs.add((left, right, field, similarity))
            for shingle in prefix:
                prefix_index[shingle].append(index)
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
        source_group_ids = {
            ("sourceGroupId", value)
            for value in (normalize_text(metadata.get("sourceGroupId")),)
            if value
        } | {
            ("sourceDocumentId", value)
            for value in (normalize_text(metadata.get("sourceDocumentId")),)
            if value
        }
        for source_group in sorted(source_group_ids):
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

    near_pairs = near_duplicate_pairs(rows)
    for left, right, _field, _similarity in near_pairs:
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
    precomputed = [(rows[left]["id"], rows[right]["id"], field, similarity) for left, right, field, similarity in near_pairs]
    return splits, audit_splits(splits, precomputed_near_duplicates=precomputed)


def audit_splits(splits: dict[str, list[dict]], near_threshold: float = 0.90, precomputed_near_duplicates: list[tuple[str, str, str, float]] | None = None) -> dict:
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
            group_ids = {
                ("sourceGroupId", value)
                for value in (normalize_text(metadata.get("sourceGroupId")),)
                if value
            } | {
                ("sourceDocumentId", value)
                for value in (normalize_text(metadata.get("sourceDocumentId")),)
                if value
            }
            for group_kind, group_id in group_ids:
                source_groups[f"{group_kind}:{group_id}"].add(split_name)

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

    if precomputed_near_duplicates is None:
        all_rows = []
        for split_name in split_names:
            all_rows.extend(splits.get(split_name, []))
        near_pairs = near_duplicate_pairs(all_rows, near_threshold)
        candidate_pairs = [
            (all_rows[left]["id"], all_rows[right]["id"], field, similarity)
            for left, right, field, similarity in near_pairs
        ]
    else:
        candidate_pairs = precomputed_near_duplicates
    split_by_id = {
        row["id"]: split_name
        for split_name in split_names
        for row in splits.get(split_name, [])
    }
    for first_id, second_id, field, similarity in candidate_pairs:
        first_split, second_split = split_by_id.get(first_id), split_by_id.get(second_id)
        if first_split is not None and second_split is not None and first_split != second_split:
            near_duplicates.append({
                "field": field,
                "firstId": first_id,
                "secondId": second_id,
                "similarity": round(similarity, 4),
            })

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
