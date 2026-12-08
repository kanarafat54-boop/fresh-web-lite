"""Adversarial regression tests for the Fresh AI candidate-pool validator."""
from __future__ import annotations

import copy
import unittest

from training.validate_fresh_ai_candidate_pool import REPO_ROOT, load_candidate_pool, validate_candidate_pool


class CandidatePoolValidatorTests(unittest.TestCase):
    def setUp(self):
        self.audit = load_candidate_pool()

    def errors(self, mutate):
        candidate = copy.deepcopy(self.audit)
        mutate(candidate)
        return validate_candidate_pool(candidate, REPO_ROOT)

    def test_checked_in_candidate_pool_is_consistent(self):
        self.assertEqual(validate_candidate_pool(self.audit, REPO_ROOT), [])

    def test_rejects_float_where_exact_integer_required(self):
        errors = self.errors(lambda a: a["candidate_selection"].__setitem__("available_chunks", 308.0))
        self.assertTrue(any("available_chunks" in error for error in errors))

    def test_rejects_boolean_where_exact_integer_required(self):
        errors = self.errors(lambda a: a["documents"][0].__setitem__("candidate_chunks", True))
        self.assertTrue(any("candidate_chunks" in error for error in errors))

    def test_rejects_selected_count_above_cap(self):
        errors = self.errors(lambda a: a["documents"][0].__setitem__("selected_chunks", 17))
        self.assertTrue(any("selected_chunks" in error for error in errors))

    def test_rejects_selected_count_not_equal_to_deterministic_cap_rule(self):
        errors = self.errors(lambda a: a["documents"][0].__setitem__("selected_chunks", 6))
        self.assertTrue(any("min(candidate_chunks, 16)" in error for error in errors))

    def test_rejects_case_insensitive_duplicate_paths(self):
        def mutate(a):
            a["documents"][1]["path"] = a["documents"][0]["path"].lower()
        errors = self.errors(mutate)
        self.assertTrue(any("case-insensitive duplicate" in error for error in errors))

    def test_rejects_noncanonical_document_paths(self):
        errors = self.errors(lambda a: a["documents"][0].__setitem__("path", "docs/../outside.md"))
        self.assertTrue(any("canonical flat docs/*.md path" in error for error in errors))

    def test_rejects_training_generator_allowlisted_document(self):
        errors = self.errors(lambda a: a["documents"][0].__setitem__("path", "docs/FRESH_AI_CAPABILITY_PRODUCT_CONTRACT.md"))
        self.assertTrue(any("training-generator allowlisted" in error for error in errors))

    def test_rejects_training_generator_denylisted_document(self):
        errors = self.errors(lambda a: a["documents"][0].__setitem__("path", "docs/FRESH_MAIL_BACKEND_SETUP.md"))
        self.assertTrue(any("training-generator denylisted" in error for error in errors))

    def test_rejects_changed_source_document_hash(self):
        errors = self.errors(lambda a: a["documents"][0].__setitem__("sha256", "0" * 64))
        self.assertTrue(any("does not match checkout bytes" in error for error in errors))

    def test_rejects_unknown_promotion_policy_key(self):
        errors = self.errors(lambda a: a["promotion"].__setitem__("surprise", False))
        self.assertTrue(any("exactly the six approved policy keys" in error for error in errors))

    def test_rejects_enabled_promotion_flag(self):
        errors = self.errors(lambda a: a["promotion"].__setitem__("training_run_authorized", True))
        self.assertTrue(any("training_run_authorized must remain false" in error for error in errors))

    def test_rejects_changed_corpus_row_count(self):
        errors = self.errors(lambda a: a["training_corpus"].__setitem__("rows", 17095))
        self.assertTrue(any("training_corpus.rows" in error for error in errors))

    def test_rejects_duplicate_selected_document_digest(self):
        def mutate(a):
            a["documents"][1]["sha256"] = a["documents"][0]["sha256"]
        errors = self.errors(mutate)
        self.assertTrue(any("duplicate candidate document sha256" in error for error in errors))


if __name__ == "__main__":
    unittest.main()
