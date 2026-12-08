# Fresh AI Run 9 — proposed training configuration — 2026-12-08

**Status: NOT EXECUTED — explicit approval required.**

## Candidate and code

- Candidate package: [Run 9 pretraining candidate v2 with attribution index](https://drive.google.com/file/d/189lA8itf-VNnQbRVSXQvcpCx1kTTwX94/view)
- PR: https://github.com/kanarafat54-boop/fresh-web-lite/pull/323
- Trainer and model spec source: PR head `fb3e334cfab25a258953042bbec88fa284636833`
- Trainer: `training/train_fresh_unified_full.py`, SHA-256 `d96e7db5ca3006e011d61c0ae125cd5ebbfee1fd833f67837f46ff456491acbe`
- Model spec: `training/model_spec_v2.json`, SHA-256 `7359e1d8bb2c897f1d5892811f7028975fdfc7f7fc78e80fa625b89a3fe0ee59`

The exact trainer and model-spec bytes were checked against the PR head's Git blob IDs. Later commits on the branch in this sequence are documentation-only.

## Verified initialization files

Both Drive files were read and SHA-256 checked without loading the checkpoint or executing model code.

| File | Drive location | SHA-256 | Result |
|---|---|---|---|
| `fresh-unified-1-run3.pt` | [FreshAI/run3 checkpoint](https://drive.google.com/file/d/1h3exv3BbamjCVJwpK-IGDNV9twQYXuUA/view) | `298b558e89edab77745834389cb2b1979e632979f9be7b4adad1892c2f2fc25d` | MATCH |
| `tokenizer-v2.json` | [FreshAI/run3 tokenizer](https://drive.google.com/file/d/14HgSCOG5PEPRMYVYg0xKruU-Gts6fIgh/view) | `dc820bac32dd5f3bc0b47eac545d4baa33cde93da05014b2d90d0903b0c7b06c` | MATCH |

The checkpoint and tokenizer are in the same `FreshAI/run3` folder. A second tokenizer file exists in a separate `fresh-ai/run2` folder; it is outside the notebook's `FreshAI` search root, so the Run 3 path is unambiguous.

## Proposed configuration

| Setting | Proposed value |
|---|---|
| Model | `fresh-unified-1` |
| Architecture | Decoder-only causal transformer; 8 layers; hidden 512; 8 heads; FFN 2,048 |
| Vocabulary / context | 32,000 / 2,048 |
| Training sequence length | 1,024 |
| Initialization | Verified Run 3 checkpoint above |
| Tokenizer | Verified tokenizer v2 above |
| Epochs | 3.0 |
| Learning rate | `5e-5` |
| Warmup | 20 steps |
| Micro-batch | 1 example |
| Gradient accumulation | 12 |
| Effective batch | 12 examples |
| Steps per epoch | 1,508 |
| Total optimizer steps | 4,524 |
| Save interval | 50 steps |
| Evaluation interval | 100 steps |
| Evaluation batches | 324 (all 324 validation examples at each evaluation) |
| Random seed | 42 |
| `torch.compile` | Off |
| Output run ID | `fresh-unified-1-run9-attributed-v2` |
| Output folder | `FreshAI/run9-attributed-v2/attempt-01` |

### Why batch 1 × 12

The example-stream trainer computes batches from example counts. With the retained 18,096 training examples, an effective batch of 32 would leave 16 examples unused each epoch. The proposed effective batch of 12 divides both 18,096 training rows and 324 validation rows exactly. The validate-only run with this configuration reported 1,508 batches per epoch, 4,524 steps for 3 epochs, and **zero dropped training rows**. Micro-batch 1 is the conservative memory choice; no GPU benchmark was run.

The trainer uses AdamW (weight decay 0.1; betas 0.9/0.95), cosine learning-rate decay, gradient clipping at 1.0, and fused AdamW when CUDA is available.

## Exact validate-only result

The repository trainer was run against the packaged example streams using the proposed sequence length, batch shape, epoch count, learning rate, warmup, evaluation cadence, seed, and full-validation evaluation setting.

Result: `validated-no-training`.

- Train: 18,096 rows; 0 overlength.
- Validation: 324 rows; 0 overlength.
- Batches per epoch: 1,508.
- Steps: 4,524.
- Dropped train rows per epoch: 0.
- Checkpoint created: false.
- Training started: false.

## Proposed command

After the owner explicitly approves training, extract the outer archive and its nested candidate ZIP, clone/checkout the PR branch at the verified head, mount Drive, then run from the repository root:

```bash
python training/train_fresh_unified_full.py \
  --train-examples-dir /content/run9-candidate-v2/example-streams/train \
  --val-examples-dir /content/run9-candidate-v2/example-streams/validation \
  --tokenizer /content/drive/MyDrive/FreshAI/run3/tokenizer-v2.json \
  --spec training/model_spec_v2.json \
  --out-dir /content/drive/MyDrive/FreshAI/run9-attributed-v2/attempt-01 \
  --run-id fresh-unified-1-run9-attributed-v2 \
  --seq-len 1024 \
  --micro-batch 1 \
  --accum 12 \
  --epochs 3.0 \
  --lr 0.00005 \
  --warmup 20 \
  --eval-every 100 \
  --save-every 50 \
  --eval-blocks 324 \
  --seed 42 \
  --init-from /content/drive/MyDrive/FreshAI/run3/fresh-unified-1-run3.pt
```

No `--max-steps` override is needed; the trainer computes 4,524 from the exact example count and batch shape. `--compile` is intentionally omitted.

## Approval boundary

This is a proposed configuration, not authorization. No training run, model forward pass, optimizer step, checkpoint load/save, promotion, runtime switch, or production change has occurred. Start only after explicit approval of this exact configuration and the remaining source-attribution limitations documented in [the attribution gate](FRESH_AI_RUN9_LICENSE_ATTRIBUTION_GATE_2026-12-08.md).
