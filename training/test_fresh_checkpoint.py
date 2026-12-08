"""Tests for restricted tensor-only checkpoint deserialization."""
import pickle
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import torch

from fresh_checkpoint import extract_model_state_dict, safe_torch_load


class UnsafePayload:
    def __init__(self):
        self.value = "must not deserialize"


class SafeCheckpointTests(unittest.TestCase):
    def test_tensor_checkpoint_loads_with_weights_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "model.pt"
            expected = {"weight": torch.arange(4, dtype=torch.float32)}
            torch.save({"state_dict": expected, "seed": 42}, path)
            with patch("torch.load", wraps=torch.load) as loader:
                payload = safe_torch_load(path)
            self.assertTrue(loader.call_args.kwargs["weights_only"])
            actual = extract_model_state_dict(payload)
            torch.testing.assert_close(actual["weight"], expected["weight"])

    def test_legacy_model_key_is_supported(self):
        state = {"weight": torch.ones(2)}
        self.assertIs(extract_model_state_dict({"model": state}), state)

    def test_non_tensor_model_state_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "only string keys and tensors"):
            extract_model_state_dict({"state_dict": {"weight": "not-a-tensor"}})

    def test_unsupported_torch_build_fails_closed_without_retry(self):
        with patch("torch.load", side_effect=TypeError("weights_only unsupported")) as loader:
            with self.assertRaisesRegex(RuntimeError, "refusing unsafe"):
                safe_torch_load("unused.pt")
        self.assertEqual(loader.call_count, 1)
        self.assertTrue(loader.call_args.kwargs["weights_only"])

    def test_optimizer_resume_payload_is_supported_by_weights_only(self):
        model = torch.nn.Linear(2, 1)
        optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3)
        loss = model(torch.ones((1, 2))).sum()
        loss.backward()
        optimizer.step()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "resume.pt"
            torch.save({
                "model": model.state_dict(),
                "optimizer": optimizer.state_dict(),
                "scaler": {},
                "step": 1,
                "tokens_seen": 2,
                "trainingDataFormat": "legacy-flat-stream-v1",
            }, path)
            payload = safe_torch_load(path)
            self.assertEqual(payload["step"], 1)
            self.assertIsInstance(payload["optimizer"], dict)
            extract_model_state_dict(payload)

    def test_custom_python_object_is_rejected_by_restricted_loader(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "unsafe.pt"
            torch.save({"payload": UnsafePayload()}, path)
            with self.assertRaises(pickle.UnpicklingError):
                safe_torch_load(path)


if __name__ == "__main__":
    unittest.main()
