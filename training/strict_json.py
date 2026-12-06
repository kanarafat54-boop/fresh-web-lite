"""Strict JSON decoding shared by Fresh AI evidence validators."""
from __future__ import annotations

import json
from typing import Any


def _reject_constant(value: str) -> None:
    raise ValueError(f"non-standard JSON numeric constant: {value}")


def _unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key: {key!r}")
        result[key] = value
    return result


def strict_json_loads(raw: str) -> Any:
    """Parse RFC-compatible JSON and reject duplicate keys at every nesting level."""
    return json.loads(
        raw,
        object_pairs_hook=_unique_object,
        parse_constant=_reject_constant,
    )
