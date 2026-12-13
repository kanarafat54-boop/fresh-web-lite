# Fresh AI inference efficiency and KV-cache measurement

## Scope

The current Fresh AI inference adapter is an HTTP boundary around an inference service. It does not own the model server's attention implementation or KV-cache allocator. Enabling a cache flag in the client would not implement PagedAttention or prove reuse, so this change adds a comparable measurement contract instead of claiming an unimplemented optimization.

## Metrics

The profile contract records prompt prefill time, decode time, prompt/generated token counts, KV-cache hits/lookups, and peak memory. Baseline and candidate profiles are comparable only when their workload hash and environment fingerprint match and each has at least 30 samples.

The comparison reports decode throughput, prefill throughput, p50/p95 latency, peak memory, cache-hit rate, and a 20x target check. Synthetic fixtures can test calculations but are explicitly barred from capability claims.

## Implementation path

1. Add backend-side KV-cache metrics and stable workload IDs.
2. Record baseline and candidate runs on the same prompts, model checkpoint, hardware, batch size and concurrency.
3. Measure cache hit rate, prefill/decode throughput, p95 latency and peak memory.
4. Test cache isolation across users/sessions and ensure sensitive prompts are not reused across security boundaries.
5. Only consider enabling cache optimizations after correctness, tenant isolation and repeatability tests pass.

No inference service, cache setting, model weights, or production deployment was changed by adding this measurement contract.
