"""Fresh Unified v1 decoder-only model with RoPE attention."""
from __future__ import annotations

import math
import torch
from torch import nn


class RMSNorm(nn.Module):
    def __init__(self, dim: int, eps: float = 1e-6):
        super().__init__()
        self.weight = nn.Parameter(torch.ones(dim))
        self.eps = eps

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        rms = x.pow(2).mean(dim=-1, keepdim=True)
        return x * torch.rsqrt(rms + self.eps) * self.weight


class SwiGLU(nn.Module):
    def __init__(self, dim: int, hidden: int):
        super().__init__()
        self.gate = nn.Linear(dim, hidden, bias=False)
        self.up = nn.Linear(dim, hidden, bias=False)
        self.down = nn.Linear(hidden, dim, bias=False)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.down(torch.nn.functional.silu(self.gate(x)) * self.up(x))


def rotate_half(x: torch.Tensor) -> torch.Tensor:
    return torch.stack((-x[..., 1::2], x[..., ::2]), dim=-1).flatten(-2)


def apply_rope(x: torch.Tensor, cos: torch.Tensor, sin: torch.Tensor) -> torch.Tensor:
    return x * cos + rotate_half(x) * sin


class CausalSelfAttention(nn.Module):
    def __init__(self, dim: int, heads: int, max_seq: int):
        super().__init__()
        if dim % heads:
            raise ValueError("hidden size must be divisible by attention heads")
        self.heads = heads
        self.head_dim = dim // heads
        if self.head_dim % 2:
            raise ValueError("attention head dimension must be even for RoPE")
        self.qkv = nn.Linear(dim, dim * 3, bias=False)
        self.out = nn.Linear(dim, dim, bias=False)
        inv_freq = 1.0 / (10000 ** (torch.arange(0, self.head_dim, 2).float() / self.head_dim))
        positions = torch.arange(max_seq).float()
        freqs = torch.outer(positions, inv_freq)
        self.register_buffer("rope_cos", freqs.cos().repeat_interleave(2, dim=-1)[None, None], persistent=False)
        self.register_buffer("rope_sin", freqs.sin().repeat_interleave(2, dim=-1)[None, None], persistent=False)
        self.register_buffer("mask", torch.tril(torch.ones(max_seq, max_seq, dtype=torch.bool)), persistent=False)

    def forward(self, x: torch.Tensor, attention_mask: torch.Tensor | None = None) -> torch.Tensor:
        b, t, c = x.shape
        q, k, v = self.qkv(x).chunk(3, dim=-1)
        q = q.view(b, t, self.heads, self.head_dim).transpose(1, 2)
        k = k.view(b, t, self.heads, self.head_dim).transpose(1, 2)
        v = v.view(b, t, self.heads, self.head_dim).transpose(1, 2)
        cos = self.rope_cos[:, :, :t].to(dtype=q.dtype, device=q.device)
        sin = self.rope_sin[:, :, :t].to(dtype=q.dtype, device=q.device)
        q, k = apply_rope(q, cos, sin), apply_rope(k, cos, sin)
        # Preserve the exact legacy fast path when no padding mask is supplied.
        if attention_mask is None:
            y = torch.nn.functional.scaled_dot_product_attention(q, k, v, is_causal=True)
        else:
            if attention_mask.shape != (b, t):
                raise ValueError(f"attention_mask must have shape {(b, t)}")
            valid_keys = attention_mask.to(device=x.device, dtype=torch.bool)[:, None, None, :]
            causal = torch.ones((t, t), dtype=torch.bool, device=x.device).tril()[None, None, :, :]
            # SDPA boolean masks use True for allowed query-key pairs.
            y = torch.nn.functional.scaled_dot_product_attention(q, k, v, attn_mask=causal & valid_keys)
        return self.out(y.transpose(1, 2).contiguous().view(b, t, c))


class TransformerBlock(nn.Module):
    def __init__(self, dim: int, heads: int, ff: int, max_seq: int):
        super().__init__()
        self.norm1 = RMSNorm(dim)
        self.attn = CausalSelfAttention(dim, heads, max_seq)
        self.norm2 = RMSNorm(dim)
        self.ff = SwiGLU(dim, ff)

    def forward(self, x: torch.Tensor, attention_mask: torch.Tensor | None = None) -> torch.Tensor:
        x = x + self.attn(self.norm1(x), attention_mask=attention_mask)
        return x + self.ff(self.norm2(x))


class FreshUnifiedLM(nn.Module):
    def __init__(self, vocab_size=32000, context_length=2048, hidden_size=512,
                 layers=8, attention_heads=8, feed_forward_size=2048):
        super().__init__()
        self.vocab_size = vocab_size
        self.context_length = context_length
        self.token_embedding = nn.Embedding(vocab_size, hidden_size)
        self.blocks = nn.ModuleList([TransformerBlock(hidden_size, attention_heads, feed_forward_size, context_length) for _ in range(layers)])
        self.norm = RMSNorm(hidden_size)
        self.lm_head = nn.Linear(hidden_size, vocab_size, bias=False)
        self.lm_head.weight = self.token_embedding.weight
        self.apply(self._init_weights)
        # Scale residual-branch output projections by depth so the residual stream stays stable.
        residual_std = 0.02 / math.sqrt(2 * layers)
        for name, param in self.named_parameters():
            if name.endswith("attn.out.weight") or name.endswith("ff.down.weight"):
                nn.init.normal_(param, mean=0.0, std=residual_std)

    @staticmethod
    def _init_weights(module: nn.Module) -> None:
        """GPT-style init (std 0.02). PyTorch's default Embedding init (std 1) with tied output
        weights gave initial loss ~480 instead of ~ln(vocab) in run 2."""
        if isinstance(module, (nn.Linear, nn.Embedding)):
            nn.init.normal_(module.weight, mean=0.0, std=0.02)

    def forward(self, input_ids: torch.Tensor, labels: torch.Tensor | None = None,
                attention_mask: torch.Tensor | None = None):
        b, t = input_ids.shape
        if t > self.context_length:
            raise ValueError(f"sequence length {t} exceeds context {self.context_length}")
        if attention_mask is not None:
            if attention_mask.shape != input_ids.shape:
                raise ValueError(f"attention_mask must have shape {tuple(input_ids.shape)}")
            attention_mask = attention_mask.to(device=input_ids.device, dtype=torch.bool)
            if not attention_mask.any(dim=1).all():
                raise ValueError("each batch row must contain at least one valid token")
        x = self.token_embedding(input_ids)
        for block in self.blocks:
            x = block(x, attention_mask=attention_mask)
        logits = self.lm_head(self.norm(x))
        loss = None if labels is None else nn.functional.cross_entropy(logits.reshape(-1, self.vocab_size), labels.reshape(-1), ignore_index=-100)
        return logits, loss


def build_fresh_model(spec: dict) -> FreshUnifiedLM:
    return FreshUnifiedLM(vocab_size=spec["vocabSize"], context_length=spec["contextLength"], hidden_size=spec["hiddenSize"], layers=spec["layers"], attention_heads=spec["attentionHeads"], feed_forward_size=spec["feedForwardSize"])
