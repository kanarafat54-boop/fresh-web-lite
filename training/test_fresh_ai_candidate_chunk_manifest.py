"""Tests for the reproducible Fresh AI candidate chunk manifest."""
from __future__ import annotations

import unittest

from training.generate_fresh_ai_candidate_chunk_manifest import (
    HISTORICAL_DIGEST,
    ROOT,
    build_manifest,
    pack_paragraphs,
)


class CandidateChunkManifestTests(unittest.TestCase):
    def test_minimum_length_applies_to_cleaned_section_not_final_fragment(self):
        # Historical packing can leave a short tail after a full-sized chunk.
        chunks = pack_paragraphs("a" * 1000 + "\n" + "b" * 117)
        self.assertEqual([len(chunk) for chunk in chunks], [1000, 117])

    def test_rebuilds_all_221_identities_from_pinned_source_documents(self):
        import json
        audit = json.loads((ROOT / "training/runs/fresh-ai-document-disjoint-candidate-audit-v1.json").read_text(encoding="utf-8"))
        manifest = build_manifest(audit, ROOT)
        self.assertEqual(len(manifest["rows"]), 221)
        short_rows = [row for row in manifest["rows"] if len(row["chunk_text"]) < 120]
        self.assertEqual(len(short_rows), 1)
        self.assertEqual(len(short_rows[0]["chunk_text"]), 117)
        self.assertEqual(short_rows[0]["path"], "docs/FRESH_FLOW_UNIVERSAL_MEDIA_ARCHITECTURE.md")
        self.assertEqual(sum(item["candidate_chunks"] for item in manifest["documents"]), 308)
        self.assertEqual(manifest["historical_aggregate"]["sha256"], HISTORICAL_DIGEST)
        self.assertFalse(manifest["historical_aggregate"]["recomputed"])
        self.assertEqual(manifest["manifest_aggregate"]["row_count"], 221)
        self.assertEqual(len(manifest["manifest_aggregate"]["sha256"]), 64)
        self.assertTrue(all(len(row["identity_sha256"]) == 64 for row in manifest["rows"]))


if __name__ == "__main__":
    unittest.main()
