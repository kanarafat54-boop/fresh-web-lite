"""CPU tests for padding-aware causal attention and checkpoint compatibility."""
import unittest

import torch

from fresh_model import FreshUnifiedLM


class AttentionMaskTests(unittest.TestCase):
    def setUp(self):
        torch.manual_seed(7)
        self.model = FreshUnifiedLM(
            vocab_size=128,
            context_length=16,
            hidden_size=32,
            layers=2,
            attention_heads=4,
            feed_forward_size=64,
        ).eval()

    def test_all_valid_mask_matches_legacy_no_mask_path(self):
        ids = torch.tensor([[1, 9, 10, 11, 2]], dtype=torch.long)
        all_valid = torch.ones_like(ids, dtype=torch.bool)
        with torch.no_grad():
            legacy_logits, _ = self.model(ids)
            masked_logits, _ = self.model(ids, attention_mask=all_valid)
        torch.testing.assert_close(masked_logits, legacy_logits, rtol=1e-5, atol=1e-6)

    def test_padding_token_values_cannot_change_valid_prefix_logits(self):
        mask = torch.tensor([[1, 0, 1, 1]], dtype=torch.bool)
        ids_a = torch.tensor([[1, 0, 10, 11]], dtype=torch.long)
        ids_b = torch.tensor([[1, 77, 10, 11]], dtype=torch.long)
        with torch.no_grad():
            logits_a, _ = self.model(ids_a, attention_mask=mask)
            logits_b, _ = self.model(ids_b, attention_mask=mask)
        torch.testing.assert_close(logits_a[:, 2:4], logits_b[:, 2:4], rtol=1e-5, atol=1e-6)

    def test_batch_rows_are_independent(self):
        batch = torch.tensor([[1, 9, 10, 2], [1, 20, 21, 2]], dtype=torch.long)
        with torch.no_grad():
            together, _ = self.model(batch)
            first, _ = self.model(batch[:1])
            second, _ = self.model(batch[1:])
        torch.testing.assert_close(together[:1], first, rtol=1e-5, atol=1e-6)
        torch.testing.assert_close(together[1:], second, rtol=1e-5, atol=1e-6)

    def test_state_dict_loads_strictly_without_new_parameter_keys(self):
        state = self.model.state_dict()
        clone = FreshUnifiedLM(
            vocab_size=128,
            context_length=16,
            hidden_size=32,
            layers=2,
            attention_heads=4,
            feed_forward_size=64,
        )
        result = clone.load_state_dict(state, strict=True)
        self.assertEqual(result.missing_keys, [])
        self.assertEqual(result.unexpected_keys, [])
        self.assertEqual(list(clone.state_dict()), list(state))
        expected = ["token_embedding.weight", "norm.weight", "lm_head.weight"]
        for layer in range(2):
            prefix = f"blocks.{layer}."
            expected.extend([
                prefix + "norm1.weight",
                prefix + "attn.qkv.weight",
                prefix + "attn.out.weight",
                prefix + "norm2.weight",
                prefix + "ff.gate.weight",
                prefix + "ff.up.weight",
                prefix + "ff.down.weight",
            ])
        # Parameter names/shapes remain the checkpoint-v1 contract; RoPE and causal
        # buffers are non-persistent and therefore do not enter state_dict.
        self.assertEqual(set(state), set(expected))

    def test_invalid_attention_masks_fail_closed(self):
        ids = torch.tensor([[1, 9, 10]], dtype=torch.long)
        with self.assertRaisesRegex(ValueError, "shape"):
            self.model(ids, attention_mask=torch.ones((1, 2), dtype=torch.bool))
        with self.assertRaisesRegex(ValueError, "at least one valid"):
            self.model(ids, attention_mask=torch.zeros_like(ids, dtype=torch.bool))


if __name__ == "__main__":
    unittest.main()
