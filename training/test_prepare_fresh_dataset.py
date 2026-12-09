import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import prepare_fresh_dataset as prepare


def example(index):
    return {
        "id": f"lineage-{index:02d}",
        "input": f"Question number {index}: explain the system.",
        "target": f"Reviewed synthetic answer number {index} with sufficient detail.",
        "metadata": {
            "domain": "research",
            "sourceType": "internal-synthetic",
            "license": "internal-synthetic",
            "authorizationId": "fwl-internal-synthetic-v1",
        },
    }


class FreshDatasetLineageTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.input_path = self.tmp / "dataset.jsonl"
        self.output_path = self.tmp / "manifest.json"

    def run_prepare(self, rows):
        self.input_path.write_text(
            "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in rows),
            encoding="utf-8",
        )
        with patch("sys.argv", [
            "prepare_fresh_dataset.py",
            "--input", str(self.input_path),
            "--output", str(self.output_path),
        ]), contextlib.redirect_stdout(io.StringIO()):
            prepare.main()
        return json.loads(self.output_path.read_text(encoding="utf-8"))

    def test_lineage_hashes_and_split_counts_recompute(self):
        manifest = self.run_prepare([example(i) for i in range(10)])
        self.assertTrue(manifest["integrityVerified"])
        self.assertEqual(manifest["exampleCount"], 10)
        self.assertEqual(manifest["lineageCount"], 10)
        self.assertEqual(sum(manifest["splitCounts"].values()), 10)
        self.assertEqual(manifest["transformationVersion"], "fresh-dataset-lineage-v1")
        source_lines = {
            json.loads(line)["id"]: line.strip()
            for line in self.input_path.read_text(encoding="utf-8").splitlines()
            if line.strip()
        }
        for split_name, rows in manifest["splits"].items():
            records = manifest["lineage"][split_name]
            self.assertEqual(len(rows), len(records))
            for row, record in zip(rows, records):
                self.assertEqual(record["id"], row["id"])
                self.assertEqual(record["sourceId"], "fwl-internal-synthetic-v1")
                self.assertEqual(record["split"], split_name)
                self.assertEqual(record["transformationVersion"], manifest["transformationVersion"])
                self.assertEqual(record["sourceHash"], prepare.digest_text(source_lines[row["id"]]))
                self.assertEqual(record["exampleSha256"], prepare.digest_text(prepare.canonical_json(row)))
                self.assertEqual(record["sourceDatasetSha256"], manifest["sourceSha256"])

    def test_missing_and_duplicate_ids_fail_closed(self):
        rows = [example(i) for i in range(10)]
        missing = [dict(row) for row in rows]
        missing[0]["id"] = " "
        with self.assertRaisesRegex(ValueError, "non-empty string"):
            self.run_prepare(missing)
        duplicate = [example(i) for i in range(10)]
        duplicate[1]["id"] = duplicate[0]["id"]
        with self.assertRaisesRegex(ValueError, "duplicate example id"):
            self.run_prepare(duplicate)

    def test_manifest_count_and_hash_tampering_is_detected(self):
        manifest = self.run_prepare([example(i) for i in range(10)])
        tampered_count = json.loads(json.dumps(manifest))
        tampered_count["splitCounts"]["train"] += 1
        with self.assertRaisesRegex(ValueError, "split counts"):
            prepare.verify_manifest(tampered_count)
        tampered_hash = json.loads(json.dumps(manifest))
        tampered_hash["lineage"]["train"][0]["exampleSha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "example hash mismatch"):
            prepare.verify_manifest(tampered_hash)


if __name__ == "__main__":
    unittest.main()
