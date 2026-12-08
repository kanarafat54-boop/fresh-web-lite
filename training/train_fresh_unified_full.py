"""Fresh Unified full training loop (GPU, resumable). Provider-independent, from-scratch weights.

Inputs are produced by build_training_mix.py (authorized rows only) and fresh_tokenizer_v2.py.
The legacy flat-stream path remains available; the opt-in example-stream path preserves row boundaries. Writes resumable checkpoints and, at the end, a
checkpoint manifest that is explicitly NOT production-ready: promotion needs held-out
evaluation, safety review and grounding tests (see docs/FRESH_AI_READINESS_AUDIT.md).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import os
import time
from pathlib import Path

import numpy as np

import fresh_pack as fp
from fresh_checkpoint import safe_torch_load, extract_model_state_dict

MODEL_ID = "fresh-unified-1"
DEFAULT_PROMPTS = [
    "What is Fresh Web Lite?",
    "Explain the difference between known and uncertain information.",
    "Andika makala kuhusu Uganda.",
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()




def validate_example_stream_binding(train_dataset, val_dataset, tokenizer_path: Path, vocab_size: int) -> str:
    """Fail closed if train/validation streams are not bound to the selected tokenizer."""
    expected_tokenizer_sha = sha256_file(tokenizer_path)
    for split_name, dataset in (("train", train_dataset), ("validation", val_dataset)):
        metadata = dataset.manifest.get("metadata")
        if not isinstance(metadata, dict):
            raise ValueError(f"{split_name} example stream has no provenance metadata")
        if metadata.get("tokenizerId") != "fresh-unified-tokenizer-v2":
            raise ValueError(f"{split_name} example stream tokenizer ID mismatch")
        if metadata.get("tokenizerSha256") != expected_tokenizer_sha:
            raise ValueError(f"{split_name} example stream tokenizer SHA-256 mismatch")
        if int(metadata.get("vocabSize", -1)) != int(vocab_size):
            raise ValueError(f"{split_name} example stream vocabulary size mismatch")
    return expected_tokenizer_sha


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--train-bin", default=None, help="Legacy flat uint16 stream; mutually exclusive with example directories")
    ap.add_argument("--val-bin", default=None, help="Legacy flat uint16 stream; mutually exclusive with example directories")
    ap.add_argument("--train-examples-dir", default=None, help="Versioned fresh-example-token-stream-v1 directory")
    ap.add_argument("--val-examples-dir", default=None, help="Versioned fresh-example-token-stream-v1 directory")
    ap.add_argument("--tokenizer", required=True)
    ap.add_argument("--spec", default=str(Path(__file__).with_name("model_spec.json")))
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--run-id", default="fresh-unified-1-run2")
    ap.add_argument("--seq-len", type=int, default=1024)
    ap.add_argument("--micro-batch", type=int, default=8)
    ap.add_argument("--accum", type=int, default=8)
    ap.add_argument("--epochs", type=float, default=3.0)
    ap.add_argument("--max-steps", type=int, default=0, help="Override computed steps (use small values for a smoke test)")
    ap.add_argument("--lr", type=float, default=6e-4)
    ap.add_argument("--warmup", type=int, default=100)
    ap.add_argument("--eval-every", type=int, default=200)
    ap.add_argument("--save-every", type=int, default=200)
    ap.add_argument("--eval-blocks", type=int, default=128)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--mix-manifest", default=None)
    ap.add_argument("--init-from", default=None, help="Start from a finished checkpoint (fine-tuning); a resumable last.pt in --out-dir still wins")
    ap.add_argument("--compile", action="store_true", help="torch.compile the training forward pass (try in the smoke test first)")
    ap.add_argument("--validate-only", action="store_true", help="Validate input manifests and bindings, then exit without training or creating checkpoints")
    args = ap.parse_args()

    legacy_mode = bool(args.train_bin and args.val_bin and not args.train_examples_dir and not args.val_examples_dir)
    example_mode = bool(args.train_examples_dir and args.val_examples_dir and not args.train_bin and not args.val_bin)
    if not (legacy_mode or example_mode):
        ap.error("provide either both --train-bin/--val-bin or both --train-examples-dir/--val-examples-dir")

    spec = json.loads(Path(args.spec).read_text(encoding="utf-8"))
    if spec["modelId"] != MODEL_ID:
        raise SystemExit("spec is not bound to fresh-unified-1")
    if args.seq_len <= 0 or args.micro_batch <= 0 or args.accum <= 0 or args.epochs <= 0:
        ap.error("--seq-len, --micro-batch, --accum, and --epochs must all be positive")
    if args.seq_len > spec["contextLength"]:
        raise SystemExit(f"--seq-len {args.seq_len} exceeds model context {spec['contextLength']}")

    out = Path(args.out_dir)
    batch_blocks = args.micro_batch * args.accum
    tokens_per_step = batch_blocks * args.seq_len
    train_examples = val_examples = None
    train_audit = val_audit = None
    if legacy_mode:
        train = np.fromfile(args.train_bin, dtype=np.uint16)
        val = np.fromfile(args.val_bin, dtype=np.uint16)
        blocks = fp.n_blocks(len(train), args.seq_len)
        if blocks < batch_blocks:
            raise SystemExit(f"train stream too small: {blocks} blocks < batch of {batch_blocks}")
        max_steps = args.max_steps or fp.steps_for(blocks, batch_blocks, args.epochs)
        data_format = "legacy-flat-stream-v1"
        print(f"train_tokens={len(train):,} val_tokens={len(val):,} blocks={blocks:,} steps={max_steps:,} tokens/step={tokens_per_step:,}")
    else:
        train_examples = fp.ExampleTokenDataset(args.train_examples_dir)
        val_examples = fp.ExampleTokenDataset(args.val_examples_dir)
        validate_example_stream_binding(train_examples, val_examples, Path(args.tokenizer), spec["vocabSize"])
        train_audit = train_examples.audit(args.seq_len)
        val_audit = val_examples.audit(args.seq_len)
        train_overlength = train_audit["overlengthRows"]
        val_overlength = val_audit["overlengthRows"]
        if train_overlength or val_overlength:
            raise SystemExit(
                f"example stream contains overlength rows: train={train_overlength}, validation={val_overlength}; "
                "re-encode with a suitable sequence policy; no rows were truncated"
            )
        train_batches_per_epoch = len(train_examples) // batch_blocks
        if train_batches_per_epoch < 1:
            raise SystemExit(f"train example stream too small: {len(train_examples)} rows < batch of {batch_blocks}")
        max_steps = args.max_steps or max(1, int(train_batches_per_epoch * args.epochs))
        data_format = "fresh-example-token-stream-v1"
        dropped_rows = len(train_examples) % batch_blocks
        print(
            f"train_examples={len(train_examples):,} val_examples={len(val_examples):,} "
            f"batches/epoch={train_batches_per_epoch:,} dropped_train_rows/epoch={dropped_rows} "
            f"steps={max_steps:,} padded_positions/step={tokens_per_step:,}"
        )

    if args.validate_only:
        report = {
            "status": "validated-no-training",
            "trainingDataFormat": data_format,
            "trainRows": len(train_examples) if example_mode else None,
            "validationRows": len(val_examples) if example_mode else None,
            "droppedTrainRowsPerEpoch": (len(train_examples) % batch_blocks) if example_mode else None,
            "trainAudit": train_audit,
            "validationAudit": val_audit,
            "checkpointCreated": False,
            "trainingStarted": False,
        }
        print(json.dumps(report, indent=2))
        return 0

    out.mkdir(parents=True, exist_ok=True)
    import torch
    from fresh_model import build_fresh_model

    device = "cuda" if torch.cuda.is_available() else "cpu"
    torch.manual_seed(args.seed)
    model = build_fresh_model(spec).to(device)
    n_params = sum(p.numel() for p in model.parameters())
    print(f"device={device} params={n_params / 1e6:.1f}M")
    use_bf16 = device == "cuda" and torch.cuda.is_bf16_supported()
    amp_dtype = torch.bfloat16 if use_bf16 else torch.float16
    use_amp = device == "cuda"
    scaler = torch.amp.GradScaler("cuda", enabled=use_amp and not use_bf16)

    decay = [p for p in model.parameters() if p.ndim >= 2]
    no_decay = [p for p in model.parameters() if p.ndim < 2]
    opt = torch.optim.AdamW([{"params": decay, "weight_decay": 0.1}, {"params": no_decay, "weight_decay": 0.0}],
                            lr=args.lr, betas=(0.9, 0.95), fused=(device == "cuda"))

    if args.init_from:
        init = safe_torch_load(args.init_from, map_location=device)
        model.load_state_dict(extract_model_state_dict(init), strict=True)
        print(f"initialized weights from {args.init_from}")
    last = out / "last.pt"
    step = 0
    tokens_seen = 0
    resumed_loss = float("nan")
    if last.exists():
        ck = safe_torch_load(last, map_location=device)
        model.load_state_dict(extract_model_state_dict(ck), strict=True)
        if not isinstance(ck.get("optimizer"), dict) or not isinstance(ck.get("step"), int):
            raise ValueError("resumable checkpoint is missing optimizer state or integer step")
        saved_format = ck.get("trainingDataFormat", "legacy-flat-stream-v1")
        if saved_format != data_format:
            raise ValueError(f"cannot resume {saved_format} checkpoint with {data_format} inputs")
        opt.load_state_dict(ck["optimizer"])
        if ck.get("scaler"):
            scaler.load_state_dict(ck["scaler"])
        step = ck["step"]
        tokens_seen = int(ck.get("tokens_seen", step * tokens_per_step))
        resumed_loss = ck.get("train_loss", float("nan"))
        print(f"resumed from step {step}")

    def autocast():
        return torch.amp.autocast("cuda", dtype=amp_dtype, enabled=use_amp)

    @torch.no_grad()
    def evaluate() -> float:
        model.eval()
        if legacy_mode:
            count = min(args.eval_blocks, fp.n_blocks(len(val), args.seq_len))
            if count == 0:
                model.train()
                return float("nan")
            losses = []
            for i in range(0, count, args.micro_batch):
                pairs = [fp.get_block(val, j, args.seq_len) for j in range(i, min(i + args.micro_batch, count))]
                x = torch.from_numpy(np.stack([p[0] for p in pairs])).to(device)
                y = torch.from_numpy(np.stack([p[1] for p in pairs])).to(device)
                with autocast():
                    _, loss = model(x, y)
                losses.append(float(loss) * len(pairs))
            model.train()
            return sum(losses) / count

        max_eval_batches = min(args.eval_blocks, math.ceil(len(val_examples) / args.micro_batch))
        loss_sum = 0.0
        supervised_tokens = 0
        for batch_index in range(max_eval_batches):
            start = batch_index * args.micro_batch
            examples = [val_examples[i] for i in range(start, min(start + args.micro_batch, len(val_examples)))]
            x_np, y_np, mask_np = fp.collate_examples(examples, args.seq_len)
            x = torch.from_numpy(x_np).to(device)
            y = torch.from_numpy(y_np).to(device)
            mask = torch.from_numpy(mask_np).to(device)
            with autocast():
                logits, _ = model(x, y, attention_mask=mask)
                batch_loss_sum = torch.nn.functional.cross_entropy(
                    logits.reshape(-1, model.vocab_size), y.reshape(-1),
                    ignore_index=-100, reduction="sum"
                )
            count_labels = int((y != -100).sum())
            loss_sum += float(batch_loss_sum)
            supervised_tokens += count_labels
        model.train()
        return loss_sum / supervised_tokens if supervised_tokens else float("nan")

    def save_last():
        tmp = out / "last.pt.tmp"
        torch.save({"model": model.state_dict(), "optimizer": opt.state_dict(), "scaler": scaler.state_dict(), "step": step,
                    "train_loss": train_loss, "tokens_seen": tokens_seen, "trainingDataFormat": data_format}, tmp)
        os.replace(tmp, last)

    model.train()
    train_model = torch.compile(model) if args.compile else model
    batches = (fp.iter_batches(train, args.seq_len, batch_blocks, step, args.seed)
               if legacy_mode else fp.iter_example_batches(train_examples, args.seq_len, batch_blocks, step, args.seed))
    t0, session_tokens, train_loss, val_loss = time.time(), 0, resumed_loss, float("nan")
    while step < max_steps:
        batch = next(batches)
        if legacy_mode:
            xs, ys = batch
            masks = None
            supervised_tokens = None
        else:
            xs, ys, masks = batch
            supervised_tokens = int((ys != -100).sum())
            if supervised_tokens <= 0:
                raise SystemExit("example batch contains no supervised target tokens")
        lr = fp.cosine_lr(step, warmup=args.warmup, max_steps=max_steps, peak=args.lr)
        for g in opt.param_groups:
            g["lr"] = lr
        opt.zero_grad(set_to_none=True)
        total = 0.0
        for m in range(args.accum):
            sl = slice(m * args.micro_batch, (m + 1) * args.micro_batch)
            x = torch.from_numpy(xs[sl]).to(device)
            y = torch.from_numpy(ys[sl]).to(device)
            mask = torch.from_numpy(masks[sl]).to(device) if masks is not None else None
            with autocast():
                if mask is None:
                    _, loss = train_model(x, y)
                    scaled_loss = loss / args.accum
                    total += float(loss.detach()) / args.accum
                else:
                    logits, _ = train_model(x, y, attention_mask=mask)
                    loss_sum = torch.nn.functional.cross_entropy(
                        logits.reshape(-1, model.vocab_size), y.reshape(-1),
                        ignore_index=-100, reduction="sum"
                    )
                    scaled_loss = loss_sum / supervised_tokens
                    total += float(loss_sum.detach())
            scaler.scale(scaled_loss).backward()
        scaler.unscale_(opt)
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        scaler.step(opt)
        scaler.update()
        step += 1
        step_tokens = tokens_per_step if masks is None else int(masks.sum())
        session_tokens += step_tokens
        tokens_seen += step_tokens
        train_loss = total if masks is None else total / supervised_tokens
        if not math.isfinite(total):
            raise SystemExit(f"non-finite loss at step {step}; stopping (checkpoint kept at last save)")
        if step % 10 == 0 or step == 1:
            rate = session_tokens / max(1e-9, time.time() - t0)
            print(f"step {step}/{max_steps} loss {train_loss:.4f} lr {lr:.2e} {rate:,.0f} tok/s")
        if step % args.eval_every == 0 or step == max_steps:
            val_loss = evaluate()
            print(f"  eval step {step}: val_loss {val_loss:.4f} ppl {math.exp(val_loss):.1f}")
        if step % args.save_every == 0 or step == max_steps:
            save_last()

    if math.isnan(val_loss):
        val_loss = evaluate()
    final = out / f"{args.run_id}.pt"
    torch.save({"model_id": MODEL_ID, "tokenizer_id": "fresh-unified-tokenizer-v2", "state_dict": model.state_dict(), "seed": args.seed}, final)
    smoke = max_steps < 200
    manifest = {
        "schema": "fresh-unified-checkpoint-v1", "modelId": MODEL_ID, "runId": args.run_id, "executionStatus": "completed",
        "tokenizerId": "fresh-unified-tokenizer-v2", "tokenizerSha256": sha256_file(Path(args.tokenizer)),
        "trainingDataFormat": data_format,
        "trainBinSha256": sha256_file(Path(args.train_bin)) if args.train_bin else None,
        "valBinSha256": sha256_file(Path(args.val_bin)) if args.val_bin else None,
        "trainExampleManifestSha256": sha256_file(Path(args.train_examples_dir) / "manifest.json") if args.train_examples_dir else None,
        "valExampleManifestSha256": sha256_file(Path(args.val_examples_dir) / "manifest.json") if args.val_examples_dir else None,
        "droppedTrainRowsPerEpoch": (len(train_examples) % batch_blocks) if example_mode else 0,
        "trainExampleAudit": train_audit,
        "validationExampleAudit": val_audit,
        "mixManifestSha256": sha256_file(Path(args.mix_manifest)) if args.mix_manifest else None,
        "initFromSha256": sha256_file(Path(args.init_from)) if args.init_from else None,
        "checkpointSha256": sha256_file(final), "parameters": n_params, "steps": step, "seqLen": args.seq_len,
        "tokensSeen": tokens_seen,
        "finalTrainLoss": train_loss if math.isfinite(train_loss) else None, "heldOutLoss": val_loss,
        "heldOutPerplexity": math.exp(val_loss) if math.isfinite(val_loss) else None, "device": device,
        "pipelineSmokeTest": smoke, "productionReady": False,
        "evaluation": {"heldOutLM": "done" if math.isfinite(val_loss) else "missing", "safetyReview": "pending",
                       "groundingAndTruthEval": "pending", "capabilityEval": "pending"},
        "note": "Real optimizer run on the authorized, screened mix. Not promoted: weightsStatus stays training-required until the evaluation gates pass.",
    }
    (out / f"{args.run_id}.manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(manifest, indent=2))

    # Short qualitative samples (no KV cache; fine for a handful of tokens).
    from tokenizers import Tokenizer
    tok = Tokenizer.from_file(args.tokenizer)
    model.eval()
    lines = []
    for prompt in DEFAULT_PROMPTS:
        ids = [fp.BOS] + tok.encode(prompt).ids + [fp.SEP]
        for _ in range(80):
            x = torch.tensor([ids[-spec["contextLength"]:]], device=device)
            with torch.no_grad(), autocast():
                logits, _ = model(x)
            probs = torch.softmax(logits[0, -1].float() / 0.8, dim=-1)
            top = torch.topk(probs, 40)
            nxt = int(top.indices[torch.multinomial(top.values / top.values.sum(), 1)])
            if nxt == fp.EOS:
                break
            ids.append(nxt)
        text = tok.decode(ids[len(tok.encode(prompt).ids) + 2:])
        lines.append(f"PROMPT: {prompt}\nREPLY: {text}\n")
    (out / f"{args.run_id}.samples.txt").write_text("\n".join(lines), encoding="utf-8")
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
