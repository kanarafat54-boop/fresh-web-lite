"""Preflight tests for the opt-in example-aware trainer data binding."""
import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import fresh_pack as fp
from train_fresh_unified_full import validate_example_stream_binding, sha256_file, main


class ExampleTrainerBindingTests(unittest.TestCase):
    def test_train_and_validation_must_match_tokenizer_hash_and_vocab(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tokenizer = root / "tokenizer.json"
            tokenizer.write_text('{"vocab":"test"}', encoding="utf-8")
            metadata = {
                "tokenizerId": "fresh-unified-tokenizer-v2",
                "tokenizerSha256": sha256_file(tokenizer),
                "vocabSize": 128,
            }
            train_dir = root / "train"
            val_dir = root / "val"
            fp.write_example_stream([[fp.BOS, 10, fp.SEP, 20, fp.EOS]], train_dir, metadata=metadata)
            fp.write_example_stream([[fp.BOS, 11, fp.SEP, 21, fp.EOS]], val_dir, metadata=metadata)
            train = fp.ExampleTokenDataset(train_dir)
            val = fp.ExampleTokenDataset(val_dir)
            self.assertEqual(
                validate_example_stream_binding(train, val, tokenizer, 128),
                metadata["tokenizerSha256"],
            )

    def test_validate_only_preflights_both_splits_without_creating_checkpoint(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tokenizer = root / "tokenizer.json"
            tokenizer.write_text("test tokenizer", encoding="utf-8")
            spec = root / "spec.json"
            spec.write_text(json.dumps({
                "modelId": "fresh-unified-1",
                "contextLength": 16,
                "vocabSize": 128,
            }), encoding="utf-8")
            metadata = {
                "tokenizerId": "fresh-unified-tokenizer-v2",
                "tokenizerSha256": sha256_file(tokenizer),
                "vocabSize": 128,
            }
            train_dir = root / "train"
            val_dir = root / "val"
            examples = [[fp.BOS, 10, fp.SEP, 20, fp.EOS], [fp.BOS, 11, fp.SEP, 21, fp.EOS]]
            fp.write_example_stream(examples, train_dir, metadata=metadata)
            fp.write_example_stream(examples, val_dir, metadata=metadata)
            out_dir = root / "must-not-be-created"
            argv = [
                "train_fresh_unified_full.py",
                "--train-examples-dir", str(train_dir),
                "--val-examples-dir", str(val_dir),
                "--tokenizer", str(tokenizer),
                "--spec", str(spec),
                "--out-dir", str(out_dir),
                "--seq-len", "8",
                "--micro-batch", "1",
                "--accum", "1",
                "--validate-only",
            ]
            output = io.StringIO()
            with patch.object(sys, "argv", argv), contextlib.redirect_stdout(output):
                result = main()
            self.assertEqual(result, 0)
            self.assertIn('"status": "validated-no-training"', output.getvalue())
            self.assertIn('"trainingStarted": false', output.getvalue())
            self.assertFalse(out_dir.exists())

    def test_mismatched_tokenizer_hash_fails_before_training(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tokenizer = root / "tokenizer.json"
            tokenizer.write_text("current tokenizer", encoding="utf-8")
            bad_metadata = {
                "tokenizerId": "fresh-unified-tokenizer-v2",
                "tokenizerSha256": "0" * 64,
                "vocabSize": 128,
            }
            train_dir = root / "train"
            val_dir = root / "val"
            fp.write_example_stream([[fp.BOS, 10, fp.SEP, 20, fp.EOS]], train_dir, metadata=bad_metadata)
            fp.write_example_stream([[fp.BOS, 11, fp.SEP, 21, fp.EOS]], val_dir, metadata=bad_metadata)
            train = fp.ExampleTokenDataset(train_dir)
            val = fp.ExampleTokenDataset(val_dir)
            with self.assertRaisesRegex(ValueError, "tokenizer SHA-256 mismatch"):
                validate_example_stream_binding(train, val, tokenizer, 128)

    def test_mismatched_vocabulary_size_fails_before_training(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tokenizer = root / "tokenizer.json"
            tokenizer.write_text("current tokenizer", encoding="utf-8")
            metadata = {
                "tokenizerId": "fresh-unified-tokenizer-v2",
                "tokenizerSha256": sha256_file(tokenizer),
                "vocabSize": 127,
            }
            train_dir = root / "train"
            val_dir = root / "val"
            fp.write_example_stream([[fp.BOS, 10, fp.SEP, 20, fp.EOS]], train_dir, metadata=metadata)
            fp.write_example_stream([[fp.BOS, 11, fp.SEP, 21, fp.EOS]], val_dir, metadata=metadata)
            train = fp.ExampleTokenDataset(train_dir)
            val = fp.ExampleTokenDataset(val_dir)
            with self.assertRaisesRegex(ValueError, "vocabulary size mismatch"):
                validate_example_stream_binding(train, val, tokenizer, 128)


if __name__ == "__main__":
    unittest.main()
