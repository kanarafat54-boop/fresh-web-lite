"""Torch-free helpers for Fresh Unified training: sequence packing, LR schedule, data order.

Kept separate from the trainer so it can be unit-tested without a GPU or PyTorch.
"""
from __future__ import annotations

import math
from typing import Iterable, Iterator

import numpy as np

PAD, BOS, EOS, SEP = 0, 1, 2, 3


def row_to_ids(row: dict, encode) -> list[int]:
    """[BOS] input [SEP] target [EOS] using any callable `encode(str) -> list[int]`."""
    return [BOS] + list(encode(row["input"])) + [SEP] + list(encode(row["target"])) + [EOS]


def to_stream(rows: Iterable[dict], encode, vocab_size: int) -> np.ndarray:
    """Concatenate all rows into one uint16 token stream (vocab must fit in uint16)."""
    if vocab_size > 65535:
        raise ValueError("vocab too large for uint16 stream")
    chunks = [np.asarray(row_to_ids(r, encode), dtype=np.uint16) for r in rows]
    return np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.uint16)


def n_blocks(stream_len: int, seq_len: int) -> int:
    """Number of (input, label) blocks of length seq_len available in a stream."""
    return max(0, (stream_len - 1) // seq_len)


def get_block(stream: np.ndarray, index: int, seq_len: int) -> tuple[np.ndarray, np.ndarray]:
    start = index * seq_len
    x = stream[start:start + seq_len].astype(np.int64)
    y = stream[start + 1:start + seq_len + 1].astype(np.int64)
    if len(x) != seq_len or len(y) != seq_len:
        raise IndexError("block out of range")
    return x, y


def block_order(count: int, epoch: int, seed: int) -> np.ndarray:
    """Deterministic per-epoch shuffle, so resuming mid-epoch reproduces the same order."""
    return np.random.default_rng(seed * 1_000_003 + epoch).permutation(count)


def cosine_lr(step: int, *, warmup: int, max_steps: int, peak: float, floor_ratio: float = 0.1) -> float:
    if step < warmup:
        return peak * (step + 1) / max(1, warmup)
    if step >= max_steps:
        return peak * floor_ratio
    progress = (step - warmup) / max(1, max_steps - warmup)
    return peak * (floor_ratio + (1 - floor_ratio) * 0.5 * (1 + math.cos(math.pi * progress)))


def steps_for(blocks: int, batch_blocks: int, epochs: float) -> int:
    return max(1, int(blocks // batch_blocks * epochs))


def iter_batches(stream: np.ndarray, seq_len: int, batch_blocks: int, start_step: int, seed: int) -> Iterator[tuple[np.ndarray, np.ndarray]]:
    """Yield (x, y) arrays of shape (batch_blocks, seq_len), resuming at `start_step`."""
    count = n_blocks(len(stream), seq_len)
    per_epoch = count // batch_blocks
    if per_epoch == 0:
        raise ValueError("stream too small for one batch")
    step = start_step
    while True:
        epoch, within = divmod(step, per_epoch)
        order = block_order(count, epoch, seed)
        idx = order[within * batch_blocks:(within + 1) * batch_blocks]
        pairs = [get_block(stream, int(i), seq_len) for i in idx]
        yield np.stack([p[0] for p in pairs]), np.stack([p[1] for p in pairs])
        step += 1


def row_to_example(row: dict, encode) -> list[int]:
    """Return one boundary-preserving [BOS] prompt [SEP] target [EOS] sequence."""
    if not isinstance(row, dict) or not isinstance(row.get("input"), str) or not isinstance(row.get("target"), str):
        raise ValueError("each example must contain string input and target fields")
    return [BOS] + list(encode(row["input"])) + [SEP] + list(encode(row["target"])) + [EOS]


def collate_examples(
    examples: Iterable[Iterable[int]],
    seq_len: int,
    *,
    pad_id: int = PAD,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Build isolated fixed-width examples with prompt/padding loss masked.

    Each source example occupies exactly one batch row. Sequences include BOS and EOS;
    seq_len is the maximum number of next-token predictions (len(sequence) - 1).
    Overlength examples are rejected rather than silently truncated. The returned
    attention mask is True for real input tokens and False for padding keys.
    """
    if seq_len <= 0:
        raise ValueError("seq_len must be positive")
    rows = [list(map(int, example)) for example in examples]
    if not rows:
        raise ValueError("at least one example is required")

    x = np.full((len(rows), seq_len), pad_id, dtype=np.int64)
    y = np.full((len(rows), seq_len), -100, dtype=np.int64)
    attention_mask = np.zeros((len(rows), seq_len), dtype=np.bool_)

    for row_index, tokens in enumerate(rows):
        if PAD in tokens:
            raise ValueError("example contains PAD before batch collation")
        if len(tokens) < 5 or tokens[0] != BOS or tokens[-1] != EOS:
            raise ValueError("example must have BOS, prompt, SEP, target, and EOS")
        if tokens.count(SEP) != 1:
            raise ValueError("example must contain exactly one SEP token")
        sep_index = tokens.index(SEP)
        if sep_index < 2 or sep_index >= len(tokens) - 2:
            raise ValueError("example must contain a non-empty prompt and target")
        prediction_count = len(tokens) - 1
        if prediction_count > seq_len:
            raise ValueError(
                f"example {row_index} requires {prediction_count} positions; seq_len is {seq_len}"
            )

        valid_inputs = tokens[:-1]
        labels = tokens[1:]
        x[row_index, :prediction_count] = valid_inputs
        y[row_index, :prediction_count] = labels
        # Labels at positions 0..sep_index-1 predict prompt tokens and SEP; mask them.
        # Position sep_index predicts the first target token and must remain supervised.
        y[row_index, :sep_index] = -100
        attention_mask[row_index, :prediction_count] = True

    return x, y, attention_mask



def write_example_stream(examples: Iterable[Iterable[int]], output_dir, *, metadata: dict | None = None) -> dict:
    """Write an append-only, row-boundary-preserving token stream and offset index."""
    import hashlib
    import json
    from pathlib import Path

    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    tokens_path = out / "tokens.u16"
    offsets_path = out / "offsets.u64"
    rows = 0
    token_count = 0
    with tokens_path.open("wb") as token_file, offsets_path.open("wb") as offsets_file:
        np.asarray([0], dtype="<u8").tofile(offsets_file)
        for example in examples:
            values = list(map(int, example))
            if not values:
                raise ValueError(f"example {rows} is empty")
            if any(value < 0 or value > 65535 for value in values):
                raise ValueError(f"example {rows} contains a token outside uint16 range")
            np.asarray(values, dtype="<u2").tofile(token_file)
            token_count += len(values)
            rows += 1
            np.asarray([token_count], dtype="<u8").tofile(offsets_file)
    if rows == 0:
        raise ValueError("at least one example is required")

    def digest(path: Path) -> str:
        h = hashlib.sha256()
        with path.open("rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                h.update(chunk)
        return h.hexdigest()

    manifest = {
        "schema": "fresh-example-token-stream-v1",
        "rows": rows,
        "tokenCount": token_count,
        "rejectedRows": 0,
        "truncatedRows": 0,
        "sequenceLength": None,
        "packingPolicy": "preserve-complete-example; no truncation; trainer preflight rejects overlength rows",
        "tokenDtype": "little-endian-uint16",
        "offsetDtype": "little-endian-uint64",
        "tokensFile": tokens_path.name,
        "offsetsFile": offsets_path.name,
        "tokensSha256": digest(tokens_path),
        "offsetsSha256": digest(offsets_path),
        "metadata": metadata or {},
        "trainingStarted": False,
        "checkpointCreated": False,
    }
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def iter_example_stream(output_dir, *, verify_hashes: bool = True) -> Iterator[list[int]]:
    """Read a versioned example stream, validating its manifest and row offsets."""
    import hashlib
    import json
    from pathlib import Path

    root = Path(output_dir)
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("schema") != "fresh-example-token-stream-v1":
        raise ValueError("unsupported example-stream schema")
    tokens_path = root / manifest["tokensFile"]
    offsets_path = root / manifest["offsetsFile"]

    def digest(path: Path) -> str:
        h = hashlib.sha256()
        with path.open("rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                h.update(chunk)
        return h.hexdigest()

    if verify_hashes:
        if digest(tokens_path) != manifest.get("tokensSha256"):
            raise ValueError("token stream SHA-256 mismatch")
        if digest(offsets_path) != manifest.get("offsetsSha256"):
            raise ValueError("offset index SHA-256 mismatch")
    tokens = np.fromfile(tokens_path, dtype="<u2")
    offsets = np.fromfile(offsets_path, dtype="<u8")
    if len(offsets) != int(manifest["rows"]) + 1:
        raise ValueError("offset count does not match manifest row count")
    if len(offsets) == 0 or offsets[0] != 0 or offsets[-1] != len(tokens):
        raise ValueError("offset boundaries do not match token stream")
    if np.any(offsets[1:] <= offsets[:-1]):
        raise ValueError("offsets must be strictly increasing")
    if len(tokens) != int(manifest["tokenCount"]):
        raise ValueError("token count does not match manifest")
    for start, end in zip(offsets[:-1], offsets[1:]):
        yield tokens[int(start):int(end)].astype(np.int64).tolist()



class ExampleTokenDataset:
    """Memory-mapped, hash-verified access to a versioned example token stream."""

    def __init__(self, output_dir, *, verify_hashes: bool = True):
        import hashlib
        import json
        from pathlib import Path

        self.root = Path(output_dir)
        self.manifest = json.loads((self.root / "manifest.json").read_text(encoding="utf-8"))
        if self.manifest.get("schema") != "fresh-example-token-stream-v1":
            raise ValueError("unsupported example-stream schema")
        if self.manifest.get("tokenDtype") != "little-endian-uint16" or self.manifest.get("offsetDtype") != "little-endian-uint64":
            raise ValueError("unsupported example-stream binary dtypes")
        self.tokens_path = self.root / self.manifest["tokensFile"]
        self.offsets_path = self.root / self.manifest["offsetsFile"]

        def digest(path: Path) -> str:
            h = hashlib.sha256()
            with path.open("rb") as fh:
                for chunk in iter(lambda: fh.read(1 << 20), b""):
                    h.update(chunk)
            return h.hexdigest()

        rows = int(self.manifest["rows"])
        token_count = int(self.manifest["tokenCount"])
        if rows <= 0 or token_count <= 0:
            raise ValueError("example stream must contain rows and tokens")
        if self.tokens_path.stat().st_size != token_count * 2:
            raise ValueError("token file size does not match manifest")
        if self.offsets_path.stat().st_size != (rows + 1) * 8:
            raise ValueError("offset file size does not match manifest")
        if verify_hashes:
            if digest(self.tokens_path) != self.manifest.get("tokensSha256"):
                raise ValueError("token stream SHA-256 mismatch")
            if digest(self.offsets_path) != self.manifest.get("offsetsSha256"):
                raise ValueError("offset index SHA-256 mismatch")

        self.tokens = np.memmap(self.tokens_path, dtype="<u2", mode="r")
        self.offsets = np.memmap(self.offsets_path, dtype="<u8", mode="r")
        if self.offsets[0] != 0 or self.offsets[-1] != token_count:
            raise ValueError("offset boundaries do not match token stream")
        if np.any(self.offsets[1:] <= self.offsets[:-1]):
            raise ValueError("offsets must be strictly increasing")

    def __len__(self) -> int:
        return int(self.manifest["rows"])

    def __getitem__(self, index: int) -> list[int]:
        if index < 0:
            index += len(self)
        if index < 0 or index >= len(self):
            raise IndexError("example index out of range")
        start, end = int(self.offsets[index]), int(self.offsets[index + 1])
        return self.tokens[start:end].astype(np.int64).tolist()

    def count_overlength(self, seq_len: int) -> int:
        return self.audit(seq_len)["overlengthRows"]

    def audit(self, seq_len: int) -> dict:
        """Validate every row before training and report overlength examples."""
        if seq_len <= 0:
            raise ValueError("seq_len must be positive")
        overlength = 0
        for index in range(len(self)):
            tokens = self[index]
            if PAD in tokens:
                raise ValueError(f"example {index} contains PAD before batch collation")
            if len(tokens) < 5 or tokens[0] != BOS or tokens[-1] != EOS:
                raise ValueError(f"example {index} must have BOS, prompt, SEP, target, and EOS")
            if tokens.count(SEP) != 1:
                raise ValueError(f"example {index} must contain exactly one SEP token")
            sep_index = tokens.index(SEP)
            if sep_index < 2 or sep_index >= len(tokens) - 2:
                raise ValueError(f"example {index} must contain a non-empty prompt and target")
            if len(tokens) - 1 > seq_len:
                overlength += 1
        return {"rows": len(self), "overlengthRows": overlength, "seqLen": seq_len}



def iter_example_batches(
    dataset: ExampleTokenDataset,
    seq_len: int,
    batch_size: int,
    start_step: int,
    seed: int,
) -> Iterator[tuple[np.ndarray, np.ndarray, np.ndarray]]:
    """Yield deterministic, isolated example batches; drop only the reported epoch remainder."""
    if batch_size <= 0:
        raise ValueError("batch_size must be positive")
    count = len(dataset)
    batches_per_epoch = count // batch_size
    if batches_per_epoch == 0:
        raise ValueError("example dataset too small for one full batch")
    step = start_step
    while True:
        epoch, within = divmod(step, batches_per_epoch)
        order = block_order(count, epoch, seed)
        indices = order[within * batch_size:(within + 1) * batch_size]
        batch = [dataset[int(index)] for index in indices]
        yield collate_examples(batch, seq_len)
        step += 1
