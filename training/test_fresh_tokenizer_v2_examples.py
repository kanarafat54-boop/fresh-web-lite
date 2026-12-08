"""Tests for tokenizer-v2's versioned example-stream export."""
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

import fresh_pack as fp
from fresh_tokenizer_v2 import encode_examples


class FakeEncoding:
    def __init__(self, ids):
        self.ids = ids


class FakeTokenizer:
    @staticmethod
    def from_file(_path):
        return FakeTokenizer()

    def get_vocab_size(self):
        return 128

    def encode_batch(self, texts):
        return [FakeEncoding([len(text), 10]) for text in texts]


class TokenizerExampleExportTests(unittest.TestCase):
    def test_encode_examples_writes_rows_and_provenance(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tokenizer_path = root / "tokenizer.json"
            tokenizer_path.write_text("test-tokenizer")
            source_path = root / "train.jsonl"
            source_path.write_text(
                json.dumps({"input": "q1", "target": "a1"}) + "\n" +
                json.dumps({"input": "question", "target": "answer"}) + "\n",
                encoding="utf-8",
            )
            fake_module = types.ModuleType("tokenizers")
            fake_module.Tokenizer = FakeTokenizer
            with patch.dict(sys.modules, {"tokenizers": fake_module}):
                manifest = encode_examples(tokenizer_path, source_path, root / "encoded", chunk=1)

            rows = list(fp.iter_example_stream(root / "encoded"))
            self.assertEqual(len(rows), 2)
            self.assertEqual(rows[0], [fp.BOS, 2, 10, fp.SEP, 2, 10, fp.EOS])
            self.assertEqual(rows[1], [fp.BOS, 8, 10, fp.SEP, 6, 10, fp.EOS])
            self.assertEqual(manifest["metadata"]["encoding"], "independent-input-separator-target-v1")
            self.assertEqual(manifest["metadata"]["sourceFile"], source_path.name)
            self.assertEqual(manifest["rows"], 2)


if __name__ == "__main__":
    unittest.main()
