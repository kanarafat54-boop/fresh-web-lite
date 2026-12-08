"""Rebuild the v2 identity manifest for the document-disjoint Fresh AI candidate pool.

The historical aggregate digest is preserved as an unverified reference. This tool
recomputes each selected identity from the pinned source documents and emits a
separately defined v2 aggregate digest; it never rewrites the historical audit.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / "training/runs/fresh-ai-document-disjoint-candidate-audit-v1.json"
DEFAULT_OUTPUT = ROOT / "training/runs/fresh-ai-candidate-chunk-manifest-v2.json"
HISTORICAL_DIGEST = "1b9b2dd298d6d1ea7811a8f6e403e3575c91efcdc8701ef2836fbf1b74e87c36"
MAX_CHUNK_CHARS = 1100
MIN_CHUNK_CHARS = 120
MAX_PER_DOCUMENT = 16


def sha256(value: str | bytes) -> str:
    data = value.encode("utf-8") if isinstance(value, str) else value
    return hashlib.sha256(data).hexdigest()


def strip_markdown(value: str) -> str:
    value = re.sub(r"```[\s\S]*?```", " ", value)
    value = re.sub(r"`([^`]+)`", r"\1", value)
    value = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", value)
    value = re.sub(r"[*_]{1,3}([^*_]+)[*_]{1,3}", r"\1", value)
    value = re.sub(r"^\s*>\s?", "", value, flags=re.MULTILINE)
    value = re.sub(r"^\s*[-*]\s+", "- ", value, flags=re.MULTILINE)
    value = re.sub(r"^\|?\s*[-:| ]{3,}\|?\s*$", "", value, flags=re.MULTILINE)
    value = value.replace("|", " · ")
    value = re.sub(r"[ \t]+", " ", value)
    value = re.sub(r"\n{2,}", "\n", value)
    return value.strip()


def split_sections(markdown: str) -> list[dict[str, str]]:
    sections: list[dict[str, str]] = []
    heading = "Overview"
    buffer: list[str] = []
    in_fence = False

    def flush() -> None:
        nonlocal buffer
        if "".join(buffer).strip():
            sections.append({"heading": heading, "body": "\n".join(buffer)})
        buffer = []

    for line in markdown.split("\n"):
        if line.startswith("```"):
            in_fence = not in_fence
        match = None if in_fence else re.match(r"^(#{1,3})\s+(.*)$", line)
        if match:
            flush()
            heading = re.sub(r"[`*_]", "", match.group(2)).strip() or "Overview"
        else:
            buffer.append(line)
    flush()
    return sections


def pack_paragraphs(value: str) -> list[str]:
    chunks: list[str] = []
    current = ""
    for paragraph in value.split("\n"):
        if not paragraph.strip():
            continue
        pieces = (
            re.findall(r".{1,1100}(?:\s|$)", paragraph)
            if len(paragraph) > MAX_CHUNK_CHARS
            else [paragraph]
        ) or [paragraph]
        for piece in pieces:
            if current and len(current + "\n" + piece) > MAX_CHUNK_CHARS:
                chunks.append(current)
                current = piece
            else:
                current = current + "\n" + piece if current else piece
    if current:
        chunks.append(current)
    return [chunk.strip() for chunk in chunks if chunk.strip()]


def build_document_chunks(path: str, markdown: str, document_sha256: str) -> list[dict[str, Any]]:
    chunks: list[dict[str, Any]] = []
    config_line = re.compile(
        r"\b[A-Z][A-Z0-9_]{5,}_(URL|TOKEN|KEY|SECRET|PASSWORD)\b|service_role|\.supabase\.co|\.vercel\.app|bearer\s+\S+",
        re.IGNORECASE,
    )
    for section in split_sections(markdown):
        kept = [line for line in section["body"].split("\n") if not config_line.search(line)]
        cleaned = strip_markdown("\n".join(kept))
        if len(cleaned) < MIN_CHUNK_CHARS:
            continue
        for text in pack_paragraphs(cleaned):
            identity = sha256(f"{path}\n{section['heading']}\n{text}")
            chunks.append({
                "path": path,
                "heading": section["heading"],
                "chunk_text": text,
                "document_sha256": document_sha256,
                "identity_sha256": identity,
            })
    return chunks


def build_manifest(audit: dict[str, Any], repo_root: Path = ROOT) -> dict[str, Any]:
    documents = audit.get("documents")
    if not isinstance(documents, list) or len(documents) != 20:
        raise ValueError("candidate audit must contain exactly 20 source documents")

    summaries = []
    selected_rows = []
    for document in documents:
        path = document.get("path")
        expected_hash = document.get("sha256")
        if not isinstance(path, str) or not path.startswith("docs/") or not isinstance(expected_hash, str):
            raise ValueError("candidate audit contains an invalid document path or SHA-256")
        unresolved_source = repo_root / path
        source = unresolved_source.resolve()
        docs_root = (repo_root / "docs").resolve()
        if unresolved_source.is_symlink() or source.parent != docs_root or not source.is_file():
            raise ValueError(f"candidate source is not a regular flat docs file: {path}")
        raw = source.read_bytes()
        actual_hash = sha256(raw)
        if actual_hash != expected_hash:
            raise ValueError(f"source document SHA-256 mismatch: {path}")
        markdown = raw.decode("utf-8")
        chunks = build_document_chunks(path, markdown, actual_hash)
        chunks.sort(key=lambda item: item["identity_sha256"])
        selected = chunks[:MAX_PER_DOCUMENT]
        expected_candidates = document.get("candidate_chunks")
        expected_selected = document.get("selected_chunks")
        if len(chunks) != expected_candidates or len(selected) != expected_selected:
            raise ValueError(
                f"chunk count mismatch for {path}: got {len(chunks)}/{len(selected)}, "
                f"expected {expected_candidates}/{expected_selected}"
            )
        for rank, chunk in enumerate(selected, start=1):
            selected_rows.append({**chunk, "selection_rank": rank})
        summaries.append({
            "path": path,
            "document_sha256": actual_hash,
            "candidate_chunks": len(chunks),
            "selected_chunks": len(selected),
        })

    selected_rows.sort(key=lambda item: (item["path"], item["selection_rank"]))
    if len(selected_rows) != 221 or sum(item["candidate_chunks"] for item in summaries) != 308:
        raise ValueError("reconstructed corpus must contain exactly 308 candidates and 221 selections")
    aggregate = sha256("\n".join(item["identity_sha256"] for item in selected_rows))
    return {
        "schema": "fresh-ai-candidate-chunk-manifest-v2",
        "status": "reconstructed-identities-historical-aggregate-unverified",
        "source_revision": audit.get("source_revision"),
        "selection_algorithm": "For each document, sort candidate chunks by SHA-256 of docs/<path> + newline + heading + newline + normalized chunk text; keep the first 16.",
        "chunking_contract": {
            "section_headings": "H1-H3 outside fenced code blocks",
            "max_chunk_chars": MAX_CHUNK_CHARS,
            "min_cleaned_section_chars": MIN_CHUNK_CHARS,
            "minimum_length_scope": "The 120-character threshold applies to the cleaned section before paragraph packing. A final packed fragment may be shorter; this preserves the historical chunking behavior and identity selection.",
            "config_line_filter": "Same expression as scripts/generate-fresh-knowledge-from-docs.mjs",
            "markdown_cleaning": "Mirrors stripMarkdown in scripts/generate-fresh-knowledge-from-docs.mjs",
        },
        "historical_aggregate": {
            "sha256": HISTORICAL_DIGEST,
            "recomputed": False,
            "note": "The original aggregate serialization convention is not recorded. This value is preserved, not claimed as verified by this manifest.",
        },
        "manifest_aggregate": {
            "algorithm": "SHA-256 of newline-joined identity_sha256 values in path and selection_rank order, with no trailing newline",
            "sha256": aggregate,
            "row_count": len(selected_rows),
        },
        "documents": summaries,
        "rows": selected_rows,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    audit = json.loads(AUDIT.read_text(encoding="utf-8"))
    manifest = build_manifest(audit)
    rendered = json.dumps(manifest, indent=2, ensure_ascii=False) + "\n"
    if args.check:
        existing = args.output.read_text(encoding="utf-8")
        if existing != rendered:
            raise SystemExit("FAIL: committed chunk manifest is not reproducible")
        print("Fresh AI candidate chunk manifest: PASS (221 identities and source hashes recomputed).")
    else:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered, encoding="utf-8")
        print(f"Wrote {args.output}: 308 candidate chunks, 221 selected identities.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
