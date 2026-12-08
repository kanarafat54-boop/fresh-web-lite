"""Tests for tokenizer-v2's versioned example-stream export."""
import json
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

import fresh_pack as fp
from fresh_tokenizer_v2 import encode_examples, SPECIALS, sha256_file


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

    def test_real_tokenizers_library_round_trip(self):
        from tokenizers import Tokenizer, decoders, models, pre_tokenizers, trainers

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tokenizer_path = root / "tokenizer.json"
            tok = Tokenizer(models.BPE(unk_token=None))
            tok.pre_tokenizer = pre_tokenizers.ByteLevel(add_prefix_space=False)
            tok.decoder = decoders.ByteLevel()
            trainer = trainers.BpeTrainer(
                vocab_size=300,
                special_tokens=SPECIALS,
                show_progress=False,
                initial_alphabet=pre_tokenizers.ByteLevel.alphabet(),
            )
            tok.train_from_iterator(
                ["Fresh AI boundary test", "Keep prompts separate from targets", "Uganda technology"],
                trainer=trainer,
            )
            for token_id, special in enumerate(SPECIALS):
                self.assertEqual(tok.token_to_id(special), token_id)
            tok.save(str(tokenizer_path))
            source_path = root / "source.jsonl"
            source_path.write_text(
                json.dumps({"input": "Fresh AI", "target": "separate examples"}) + "\n",
                encoding="utf-8",
            )
            manifest = encode_examples(tokenizer_path, source_path, root / "encoded")
            dataset = fp.ExampleTokenDataset(root / "encoded")
            self.assertEqual(len(dataset), 1)
            self.assertEqual(dataset[0][0], fp.BOS)
            self.assertEqual(dataset[0][-1], fp.EOS)
            self.assertEqual(dataset[0].count(fp.SEP), 1)
            self.assertEqual(manifest["metadata"]["tokenizerSha256"], sha256_file(tokenizer_path))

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
