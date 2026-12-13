import gzip
import json
import tempfile
import unittest
from pathlib import Path

import build_training_mix as mix

REG = {"hf-oasst1": {"status": "eligible", "trainingPermission": "verified", "derivativeModelPermission": "verified",
                     "evidenceRef": "x", "license": "Apache-2.0"}}


def row(i, *values):
    if len(values) == 0:
        input_text, target = f"question {i}", f"unique answer {i} with sufficient words"
    elif len(values) == 1:
        input_text, target = f"question {i}", values[0]
    elif len(values) == 2:
        input_text, target = values
    else:
        raise TypeError("row() accepts an id, optional target, or input and target")
    return {"id": f"r{i}", "input": input_text, "target": target,
            "metadata": {"authorizationId": "hf-oasst1", "license": "Apache-2.0", "sourceType": "hf-public-dataset"}}


class MixTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        rows = []
        for i in range(80):
            answer = f"canonical answer group {i} has several words"
            rows.append(row(f"{i}-a", answer))
            rows.append(row(f"{i}-b", answer.upper() + "   "))
        with gzip.open(self.tmp / "a.jsonl.gz", "wt", encoding="utf-8") as fh:
            for item in rows:
                fh.write(json.dumps(item) + "\n")
        self.recipe = {"seed": 1, "validationFraction": 0.25,
                       "sources": [{"id": "a", "path": "a.jsonl.gz", "repeat": 2},
                                   {"id": "missing", "path": "nope.jsonl", "optional": True}]}

    def test_deterministic_and_answer_groups_do_not_leak(self):
        t1, v1, rep = mix.build(self.recipe, self.tmp, REG)
        t2, v2, _ = mix.build(self.recipe, self.tmp, REG)
        self.assertEqual([r["id"] for r in t1], [r["id"] for r in t2])
        self.assertEqual([r["id"] for r in v1], [r["id"] for r in v2])
        train_answers = {mix.normalized_target(r) for r in t1}
        val_answers = {mix.normalized_target(r) for r in v1}
        self.assertFalse(train_answers & val_answers, "normalized answer groups leaked across train/validation")
        self.assertEqual(rep["splitGrouping"], "normalized-input-target-source-v2")
        self.assertEqual(len(t1) // 2 + len(v1), 160)
        self.assertGreater(len(train_answers), 0)
        self.assertGreater(len(val_answers), 0)
        self.assertEqual(rep["skipped"][0]["id"], "missing")

    def test_source_document_and_cross_field_groups_do_not_leak(self):
        rows = [
            row("a", "answer a"),
            row("b", "answer b"),
            row("c", "answer c"),
            row("d", "answer d"),
            row("e", "answer e"),
        ]
        rows[0]["metadata"]["sourceGroupId"] = "doc-shared"
        rows[1]["metadata"]["sourceGroupId"] = "doc-shared"
        rows[2]["target"] = "Cross-field shared content"
        rows[3]["input"] = "Cross-field shared content"
        with gzip.open(self.tmp / "groups.jsonl.gz", "wt", encoding="utf-8") as fh:
            for item in rows:
                fh.write(json.dumps(item) + "\n")
        recipe = {"seed": 7, "validationFraction": 0.5, "sources": [{"id": "groups", "path": "groups.jsonl.gz"}]}
        train, validation, report = mix.build(recipe, self.tmp, REG)
        placements = {item["id"]: "train" for item in train}
        placements.update({item["id"]: "validation" for item in validation})
        self.assertEqual(placements["ra"], placements["rb"])
        self.assertEqual(placements["rc"], placements["rd"])
        self.assertEqual(report["sourceGroupOverlapCount"], 0)

    def test_both_source_lineage_identifiers_are_grouped(self):
        rows = [
            row("lineage-a", "Unique prompt A", "Unique answer A"),
            row("lineage-b", "Unique prompt B", "Unique answer B"),
            row("lineage-c", "Unique prompt C", "Unique answer C"),
            row("lineage-d", "Unique prompt D", "Unique answer D"),
            row("lineage-e", "Unique prompt E", "Unique answer E"),
        ]
        rows[0]["metadata"].update({"sourceGroupId": "group-a", "sourceDocumentId": "document-a"})
        rows[1]["metadata"].update({"sourceGroupId": "group-b", "sourceDocumentId": "document-a"})
        rows[2]["metadata"].update({"sourceGroupId": "group-b", "sourceDocumentId": "document-b"})
        with gzip.open(self.tmp / "lineage.jsonl.gz", "wt", encoding="utf-8") as fh:
            for item in rows:
                fh.write(json.dumps(item) + "\n")
        recipe = {"seed": 11, "validationFraction": 0.5, "sources": [{"id": "lineage", "path": "lineage.jsonl.gz"}]}
        train, validation, _report = mix.build(recipe, self.tmp, REG)
        placements = {item["id"]: "train" for item in train}
        placements.update({item["id"]: "validation" for item in validation})
        self.assertEqual(placements["rlineage-a"], placements["rlineage-b"])
        self.assertEqual(placements["rlineage-b"], placements["rlineage-c"], "transitive source identifiers must remain in one split")

    def test_near_duplicate_prompts_do_not_leak_across_training_splits(self):
        first = (
            "Please explain the reliable procedure for validating a training dataset before "
            "model evaluation. Preserve every distinct label and prevent contamination across "
            "protected evaluation splits."
        )
        second = first.replace("reliable procedure", "reliable process")
        rows = [
            {"id": "near-a", "input": first, "target": "Unique answer A.", "metadata": {"authorizationId": "hf-oasst1", "license": "Apache-2.0", "sourceType": "hf-public-dataset"}},
            {"id": "near-b", "input": second, "target": "Unique answer B.", "metadata": {"authorizationId": "hf-oasst1", "license": "Apache-2.0", "sourceType": "hf-public-dataset"}},
            row("other-c"), row("other-d"), row("other-e"),
        ]
        with gzip.open(self.tmp / "near.jsonl.gz", "wt", encoding="utf-8") as fh:
            for item in rows:
                fh.write(json.dumps(item) + "\n")
        recipe = {"seed": 19, "validationFraction": 0.5, "sources": [{"id": "near", "path": "near.jsonl.gz"}]}
        train, validation, report = mix.build(recipe, self.tmp, REG)
        placements = {item["id"]: "train" for item in train}
        placements.update({item["id"]: "validation" for item in validation})
        self.assertEqual(placements["near-a"], placements["near-b"])
        self.assertEqual(report["integrityReport"]["nearDuplicateCount"], 0)

    def test_conflicting_duplicate_ids_fail_closed(self):
        rows = [row("same", "first answer"), row("same", "different answer"), row("other")]
        with gzip.open(self.tmp / "conflict.jsonl.gz", "wt", encoding="utf-8") as fh:
            for item in rows:
                fh.write(json.dumps(item) + "\n")
        recipe = {"seed": 1, "validationFraction": 0.25, "sources": [{"id": "conflict", "path": "conflict.jsonl.gz"}]}
        with self.assertRaisesRegex(ValueError, "conflicting duplicate example ID"):
            mix.build(recipe, self.tmp, REG)

    def test_unauthorized_row_fails_closed(self):
        with self.assertRaises(ValueError):
            mix.build(self.recipe, self.tmp, {})

    def test_required_missing_is_error(self):
        self.recipe["sources"].append({"id": "req", "path": "gone.jsonl"})
        with self.assertRaises(FileNotFoundError):
            mix.build(self.recipe, self.tmp, REG)


if __name__ == "__main__":
    unittest.main()
