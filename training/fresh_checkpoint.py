"""Restricted checkpoint loading helpers for Fresh AI training and evaluation."""
from __future__ import annotations

from pathlib import Path
from typing import Any


def safe_torch_load(path: str | Path, *, map_location: Any = "cpu") -> dict:
    """Load a tensor/primitive checkpoint only; never fall back to unrestricted pickle."""
    import torch

    try:
        payload = torch.load(path, map_location=map_location, weights_only=True)
    except TypeError as exc:
        raise RuntimeError(
            "This PyTorch build does not support weights_only=True; refusing unsafe checkpoint loading"
        ) from exc
    if not isinstance(payload, dict):
        raise ValueError("checkpoint payload must be a dictionary")
    return payload


def extract_model_state_dict(payload: dict) -> dict:
    """Return a tensor-only model state dict from supported historical payload keys."""
    import torch

    if not isinstance(payload, dict):
        raise ValueError("checkpoint payload must be a dictionary")
    state = payload.get("state_dict")
    if state is None:
        state = payload.get("model")
    if not isinstance(state, dict) or not state:
        raise ValueError("checkpoint must contain a non-empty state_dict or model mapping")
    if not all(isinstance(key, str) and isinstance(value, torch.Tensor) for key, value in state.items()):
        raise ValueError("model state mapping must contain only string keys and tensors")
    return state
