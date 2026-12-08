"""Strict, bounded JSON decoding shared by Fresh AI evidence validators."""
from __future__ import annotations

import json
import math
from typing import Any

# Evidence files are small, checked-in artifacts. Bound parser work so malformed
# or hostile inputs cannot consume unbounded memory/CPU in CI.
MAX_JSON_CHARS = 8 * 1024 * 1024
MAX_INTEGER_DIGITS = 128
MAX_JSON_DEPTH = 256


def _reject_constant(value: str) -> None:
    raise ValueError(f"non-standard JSON numeric constant: {value}")


def _finite_float(value: str) -> float:
    parsed = float(value)
    if not math.isfinite(parsed):
        raise ValueError(f"non-finite JSON number: {value}")
    return parsed


def _bounded_int(value: str) -> int:
    digits = value.lstrip("-")
    if len(digits) > MAX_INTEGER_DIGITS:
        raise ValueError("JSON integer exceeds the permitted digit limit")
    return int(value)


def _unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate JSON key: {key!r}")
        result[key] = value
    return result


def _check_nesting(raw: str) -> None:
    depth = 0
    in_string = False
    escaped = False
    for char in raw:
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\\\":
                escaped = True
            elif char == '"':
                in_string = False
            continue
        if char == '"':
            in_string = True
        elif char in "[{":
            depth += 1
            if depth > MAX_JSON_DEPTH:
                raise ValueError("JSON input is nested too deeply")
        elif char in "]}":
            depth -= 1


def strict_json_loads(raw: str) -> Any:
    """Parse bounded RFC-compatible JSON; reject duplicate keys and non-finite numbers."""
    if not isinstance(raw, str):
        raise TypeError("JSON input must be text")
    if len(raw) > MAX_JSON_CHARS:
        raise ValueError(f"JSON input exceeds {MAX_JSON_CHARS} characters")
    if raw.startswith("\\ufeff"):
        raise ValueError("JSON input must not contain a UTF-8 BOM")
    _check_nesting(raw)
    try:
        return json.loads(
            raw,
            object_pairs_hook=_unique_object,
            parse_constant=_reject_constant,
            parse_float=_finite_float,
            parse_int=_bounded_int,
        )
    except RecursionError as exc:
        raise ValueError("JSON input is nested too deeply") from exc
}