import gzip
import json
import tempfile
import unittest
from pathlib import Path

import build_training_mix as mix

REG = {"hf-oasst1": {"status": "eligible", "trainingPermission": "verified", "derivativeModelPermission": "verified",
                     "evidenceRef": "x", "license": "Apache-2.0"}}


def row(i, target=None, input_text=None):
    return {"id": f"r{i}", "input": input_text or f"question {i}", "target": target or f"unique answer {i} with sufficient words",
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

    def _write_source(self, rows, name="multi.jsonl"):
        path = self.tmp / name
        path.write_text("".join(json.dumps(item) + "\n" for item in rows), encoding="utf-8")
        return path

    def test_deterministic_and_answer_groups_do_not_leak(self):
        t1, v1, rep = mix.build(self.recipe, self.tmp, REG)
        t2, v2, _ = mix.build(self.recipe, self.tmp, REG)
        self.assertEqual([r["id"] for r in t1], [r["id"] for r in t2])
        self.assertEqual([r["id"] for r in v1], [r["id"] for r in v2])
        train_answers = {mix.normalized_target(r) for r in t1}
        val_answers = {mix.normalized_target(r) for r in v1}
        self.assertFalse(train_answers & val_answers, "normalized answer groups leaked across train/validation")
        self.assertEqual(rep["splitGrouping"], "connected-normalized-input-target-components-sha256-v1")
        self.assertEqual(len(t1) // 2 + len(v1), 160)
        self.assertGreater(len(train_answers), 0)
        self.assertGreater(len(val_answers), 0)
        self.assertEqual(rep["skipped"][0]["id"], "missing")

    def test_distinct_labels_for_same_normalized_input_are_preserved_and_grouped(self):
        rows = [
            row("multi-a", "First valid label for the same question.", "What is Fresh AI?"),
            row("multi-b", "Second valid label for the same question.", "  WHAT IS FRESH AI?  "),
        ]
        self._write_source(rows)
        recipe = {"seed": 7, "validationFraction": 0.5,
                  "sources": [{"id": "multi", "path": "multi.jsonl", "repeat": 1}]}
        train, val, report = mix.build(recipe, self.tmp, REG)
        locations = {
            item["id"]: ("train" if item in train else "validation")
            for item in train + val
        }
        self.assertEqual(set(locations), {"rmulti-a", "rmulti-b"})
        self.assertEqual(locations["rmulti-a"], locations["rmulti-b"],
                         "all labels for a normalized input must remain in one split")
        self.assertEqual(report["uniqueExampleCount"], 2)
        self.assertEqual(report["splitGroupCount"], 1)
        self.assertEqual(report["labelIntegrityPolicy"], "preserve-distinct-targets-per-normalized-input-v1")
        self.assertEqual(report["multiLabelInputCount"], 1)
        self.assertEqual(report["multiLabelExampleCount"], 2)

    def test_conflicting_duplicate_id_fails_instead_of_silently_dropping_label(self):
        rows = [
            row("same-id", "First label."),
            row("same-id", "Different label for the same ID."),
        ]
        self._write_source(rows)
        recipe = {"seed": 1, "validationFraction": 0.25,
                  "sources": [{"id": "conflict", "path": "multi.jsonl"}]}
        with self.assertRaisesRegex(ValueError, "conflicting duplicate example ID"):
            mix.build(recipe, self.tmp, REG)

    def test_exact_duplicate_id_and_content_is_reported(self):
        duplicate = row("same-id", "Same exact label.")
        self._write_source([duplicate, duplicate])
        recipe = {"seed": 1, "validationFraction": 0.25,
                  "sources": [{"id": "duplicates", "path": "multi.jsonl"}]}
        train, val, report = mix.build(recipe, self.tmp, REG)
        self.assertEqual(len(train) + len(val), 1)
        self.assertEqual(report["duplicateRowsSkipped"], 1)
        self.assertIn({"id": "rsame-id", "reason": "exact duplicate ID and content"}, report["skipped"])

    def test_unauthorized_row_fails_closed(self):
        with self.assertRaises(ValueError):
            mix.build(self.recipe, self.tmp, {})

    def test_required_missing_is_error(self):
        self.recipe["sources"].append({"id": "req", "path": "gone.jsonl"})
        with self.assertRaises(FileNotFoundError):
            mix.build(self.recipe, self.tmp, REG)


if __name__ == "__main__":
    unittest.main()
