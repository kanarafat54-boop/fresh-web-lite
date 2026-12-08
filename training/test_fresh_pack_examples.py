"""CPU-only tests for boundary-preserving Fresh Unified example packing."""
import unittest
import tempfile
from pathlib import Path

import numpy as np

import fresh_pack as fp


class ExamplePackingTests(unittest.TestCase):
    def test_row_to_example_preserves_special_token_boundaries(self):
        encoded = fp.row_to_example(
            {"input": "question", "target": "answer"},
            lambda text: [10, 11] if text == "question" else [20, 21],
        )
        self.assertEqual(encoded, [fp.BOS, 10, 11, fp.SEP, 20, 21, fp.EOS])

    def test_prompt_and_sep_labels_are_ignored_target_and_eos_remain(self):
        tokens = [fp.BOS, 10, 11, fp.SEP, 20, 21, fp.EOS]
        x, y, mask = fp.collate_examples([tokens], seq_len=8)

        np.testing.assert_array_equal(x[0, :6], tokens[:-1])
        np.testing.assert_array_equal(y[0, :3], [-100, -100, -100])
        np.testing.assert_array_equal(y[0, 3:6], [20, 21, fp.EOS])
        self.assertTrue(mask[0, :6].all())
        self.assertFalse(mask[0, 6:].any())
        self.assertTrue((y[0, 6:] == -100).all())

    def test_examples_occupy_separate_batch_rows(self):
        first = [fp.BOS, 10, fp.SEP, 20, fp.EOS]
        second = [fp.BOS, 30, fp.SEP, 40, 41, fp.EOS]
        x, y, mask = fp.collate_examples([first, second], seq_len=6)

        self.assertEqual(x.shape, (2, 6))
        np.testing.assert_array_equal(x[0, :4], first[:-1])
        np.testing.assert_array_equal(x[1, :5], second[:-1])
        self.assertFalse(mask[0, 4:].any())
        self.assertFalse(mask[1, 5:].any())
        # The second example's tokens never appear in the first batch row.
        self.assertNotIn(30, x[0].tolist())
        self.assertNotIn(40, x[0].tolist())

    def test_overlength_example_is_rejected_not_truncated(self):
        tokens = [fp.BOS, 10, fp.SEP, 20, 21, 22, fp.EOS]
        with self.assertRaisesRegex(ValueError, "requires 6 positions"):
            fp.collate_examples([tokens], seq_len=5)

    def test_malformed_or_empty_examples_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "at least one"):
            fp.collate_examples([], seq_len=8)
        with self.assertRaisesRegex(ValueError, "BOS"):
            fp.collate_examples([[10, fp.SEP, 20, fp.EOS]], seq_len=8)
        with self.assertRaisesRegex(ValueError, "exactly one SEP"):
            fp.collate_examples([[fp.BOS, 10, fp.SEP, 20, fp.SEP, 21, fp.EOS]], seq_len=8)
        with self.assertRaisesRegex(ValueError, "non-empty prompt and target"):
            fp.collate_examples([[fp.BOS, fp.SEP, 20, 21, fp.EOS]], seq_len=8)

    def test_versioned_stream_round_trip_preserves_row_boundaries(self):
        with tempfile.TemporaryDirectory() as tmp:
            examples = [
                [fp.BOS, 10, fp.SEP, 20, fp.EOS],
                [fp.BOS, 30, 31, fp.SEP, 40, fp.EOS],
            ]
            manifest = fp.write_example_stream(examples, tmp, metadata={"purpose": "unit-test"})
            self.assertEqual(manifest["schema"], "fresh-example-token-stream-v1")
            self.assertEqual(manifest["rows"], 2)
            self.assertEqual(list(fp.iter_example_stream(tmp)), examples)

    def test_versioned_stream_detects_corrupted_token_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            fp.write_example_stream([[fp.BOS, 10, fp.SEP, 20, fp.EOS]], tmp)
            token_path = Path(tmp) / "tokens.u16"
            token_path.write_bytes(token_path.read_bytes() + b"\x01\x00")
            with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
                list(fp.iter_example_stream(tmp))

    def test_memory_mapped_dataset_and_deterministic_batches(self):
        with tempfile.TemporaryDirectory() as tmp:
            examples = [
                [fp.BOS, 10 + i, fp.SEP, 30 + i, fp.EOS]
                for i in range(5)
            ]
            fp.write_example_stream(examples, tmp)
            dataset = fp.ExampleTokenDataset(tmp)
            self.assertEqual(len(dataset), 5)
            self.assertEqual(dataset.count_overlength(4), 0)
            self.assertEqual(dataset[2], examples[2])
            self.assertEqual(len(dataset) % 2, 1)  # explicit epoch remainder

            first_iter = fp.iter_example_batches(dataset, 4, 2, 0, 123)
            second_iter = fp.iter_example_batches(dataset, 4, 2, 0, 123)
            first_batch = next(first_iter)
            replay_batch = next(second_iter)
            for actual, expected in zip(first_batch, replay_batch):
                np.testing.assert_array_equal(actual, expected)
            self.assertEqual(first_batch[0].shape, (2, 4))

    def test_memory_mapped_dataset_rejects_overlength_count(self):
        with tempfile.TemporaryDirectory() as tmp:
            examples = [[fp.BOS, 10, 11, fp.SEP, 20, 21, fp.EOS]]
            fp.write_example_stream(examples, tmp)
            dataset = fp.ExampleTokenDataset(tmp)
            self.assertEqual(dataset.count_overlength(4), 1)

    def test_dataset_audit_rejects_padding_and_malformed_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            fp.write_example_stream([[fp.BOS, 10, fp.SEP, 20, fp.PAD, fp.EOS]], tmp)
            dataset = fp.ExampleTokenDataset(tmp)
            with self.assertRaisesRegex(ValueError, "contains PAD"):
                dataset.audit(8)

    def test_invalid_sequence_length_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "positive"):
            fp.collate_examples([[fp.BOS, 10, fp.SEP, 20, fp.EOS]], seq_len=0)


if __name__ == "__main__":
    unittest.main()
