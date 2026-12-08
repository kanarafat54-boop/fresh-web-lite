"""Preflight tests for the opt-in example-aware trainer data binding."""
import tempfile
import unittest
from pathlib import Path

import fresh_pack as fp
from train_fresh_unified_full import validate_example_stream_binding, sha256_file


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
