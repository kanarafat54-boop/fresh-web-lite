# Fresh AI Run 9 — experiment provenance discrepancy

**Date recorded:** 2026-12-08  
**Status:** discrepancy confirmed; original run preserved; attributed-v2 run not yet executed  
**Scope:** Google Drive artifacts for the completed Run 9 attempt, its Colab notebook, training configuration, checkpoint manifest, verification report, and evaluation outputs.

## Executive finding

The completed Drive run is **not** the approved attributed-v2 training run described in [the training configuration proposal](FRESH_AI_RUN9_TRAINING_CONFIG_PROPOSAL_2026-12-08.md). The executed notebook is the earlier `fresh-ai-run9-google-colab-v1.ipynb` workflow. It trained the original flat-token Run 9 mix using the older model spec and a GPU-benchmarked batch configuration.

This is a provenance/configuration mismatch, not evidence that Colab silently changed the approved parameters. The old notebook explicitly contains the different settings and data preparation path.

## Evidence-backed comparison

| Dimension | Approved attributed-v2 proposal | Completed Drive run |
|---|---|---|
| Notebook/workflow | Corrected example-stream workflow | `fresh-ai-run9-google-colab-v1.ipynb` |
| Source code revision | PR source pinned for trainer/spec verification: `fb3e334cfab25a258953042bbec88fa284636833` | Notebook pins `485cd62f50b114a0de6ee4aa10966e5b2e0f25b5` |
| Dataset representation | Per-example token streams with offsets | Original flat `train.bin` / `validation.bin` stream |
| Data recipe | Attribution-indexed v2 candidate; 18,096 train and 324 validation examples | Notebook-built original Run 9 mix; 20,069 train and 358 validation examples |
| Model spec | `training/model_spec_v2.json`, SHA-256 `7359e1d8bb2c897f1d5892811f7028975fdfc7f7fc78e80fa625b89a3fe0ee59` | `training/model_spec.json` |
| Micro-batch | 1 | 8 |
| Gradient accumulation | 12 | 4 |
| Effective batch | 12 | 32 |
| Optimizer steps | 4,524 | 705 |
| Run ID | `fresh-unified-1-run9-attributed-v2` | `fresh-unified-1-run9` |
| Intended output | `FreshAI/run9-attributed-v2/attempt-01` | `FreshAI/run9/attempt-20261208-1123` |

### Matching lineage

The completed run's checkpoint manifest identifies the Run 3 initialization and tokenizer v2. Their expected SHA-256 values match the approved proposal:

- Run 3 checkpoint: `298b558e89edab77745834389cb2b1979e632979f9be7b4adad1892c2f2fc25d`
- Tokenizer v2: `dc820bac32dd5f3bc0b47eac545d4baa33cde93da05014b2d90d0903b0c7b06c`

Matching initialization artifacts do **not** make the two training recipes equivalent.

## Completed-run observations

The Drive training log records 705 optimizer steps, CUDA execution, 49,947,136 parameters, final training loss 2.9442, held-out loss 3.3144, held-out perplexity 27.51, and 23,101,440 tokens seen. The downloaded checkpoint's SHA-256 was verified against its manifest.

The existing verification report records 17 technical integrity gates passed. These are artifact/structure checks, not evidence of broad capability or production readiness.

The available evaluation summary reports:

| Probe | Run 3 | Run 8 | Run 9 |
|---|---:|---:|---:|
| A — taught facts, new wording | 0/80 | 34/80 | 5/80 |
| B — unseen answers | 0/224 | 0/224 | 0/224 |
| C — answer from supplied passage | 0/80 | 0/80 | 1/80 |

The comparison report flags Run 9 as lower than Run 8 on probe A. Probe C's single hit is not distinguishable from the earlier runs in the report's comparison. Safety, truthfulness, instruction-following, and tool-use evaluations remain outstanding. These small probes are not a comprehensive model evaluation.

## Disposition and safeguards

1. Preserve the completed original Run 9 checkpoint, logs, manifest, and evaluations unchanged as an experimental artifact.
2. Do not relabel it as attributed-v2, promote it, connect it to inference, or use it as a production checkpoint.
3. Do not overwrite `FreshAI/run9-attributed-v2/attempt-01`.
4. Use a separately named corrected notebook that verifies the candidate archive, dataset stream hashes, trainer/spec hashes, Run 3 checkpoint hash, and tokenizer hash before preflight.
5. Run validate-only first. The training cell is separately gated and uses the already-approved attributed-v2 settings; it must not execute unless explicitly enabled in that cell.
6. Preserve PR #323 as open, draft, and unmerged. No production DB, runtime, or deployment changes are included.

## Artifact references

- Original Colab notebook: https://colab.research.google.com/drive/11WJ2OyUQpcHskkHe9nZhkOuXm5VD_pKH
- Original output folder: https://drive.google.com/drive/folders/1RHHKV3BwUC7H7dWiMjLNovp4ApzEjzOm
- Original training log: https://drive.google.com/file/d/1ZcnMvpv4Jpv6UiY00pOBFv9KQNQt8V1g/view
- Original checkpoint: https://drive.google.com/file/d/1u2OqsRkl0RXSeTkfaZEiD1K2YV3Ap8u4/view
- Original verification report: https://drive.google.com/file/d/1heO8mIM8mlXiwOutW2BDPDBOzcSqNYVr/view
- Original comparison report: https://drive.google.com/file/d/1cLVPGVdscFebTv8Z9xXwyY5f6p_tAu3o/view
- Candidate-v2 archive: https://drive.google.com/file/d/189lA8itf-VNnQbRVSXQvcpCx1kTTwX94/view

**Conclusion:** the completed Run 9 is valid as its own recorded experiment, but it does not satisfy the approved attributed-v2 configuration. A corrected run must be a distinct experiment with independent evidence.
