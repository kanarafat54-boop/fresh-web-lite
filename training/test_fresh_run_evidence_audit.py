import copy
import unittest

from training.audit_fresh_run_evidence import (
    load_audit,
    load_benchmark_audit,
    validate_audit,
    validate_benchmark_audit,
)
from training.strict_json import strict_json_loads
from training.validate_fresh_ai_candidate_pool import (
    PROTECTED_FLAGS,
    load_candidate_pool,
    validate_candidate_pool,
)


class FreshRunEvidenceAuditTests(unittest.TestCase):
    def test_source_audit_is_consistent(self):
        self.assertEqual(validate_audit(load_audit()), [])

    def test_promotion_cannot_be_enabled(self):
        audit = copy.deepcopy(load_audit())
        audit["policy"]["promotionAllowed"] = True
        self.assertIn("promotion must remain disabled", validate_audit(audit))

    def test_run2_nan_is_preserved_without_invalid_json(self):
        run2 = next(item for item in load_audit()["runs"] if item["run"] == 2)
        self.assertIsNone(run2["training"]["finalTrainLoss"])
        self.assertEqual(run2["training"]["rawFinalTrainLoss"], "NaN")

    def test_run5_overlap_pass_does_not_become_task_quality_pass(self):
        audit = copy.deepcopy(load_audit())
        run5 = next(item for item in audit["runs"] if item["run"] == 5)
        run5["evidenceIndex"]["taskQualityGatePassed"] = True
        self.assertIn("Run 5 task quality must not be inferred from technical gates", validate_audit(audit))

    def test_run4_leaky_reference_label_is_required(self):
        audit = copy.deepcopy(load_audit())
        run4 = next(item for item in audit["runs"] if item["run"] == 4)
        run4["evaluation"]["label"] = "candidate"
        self.assertIn("Run 4 must retain its leaky-reference label", validate_audit(audit))

    def test_shared_benchmark_is_identical_and_paired_by_reference(self):
        benchmark = load_benchmark_audit()
        self.assertEqual(benchmark["benchmark"]["rows"], 224)
        self.assertEqual(benchmark["benchmark"]["uniqueReferenceAnswers"], 112)
        self.assertEqual(benchmark["benchmark"]["sha256"], "5b032f54e6ce05bc00f2737829b1c8221174b8dfc371aaf461c47f1aee697c26")

    def test_run4_exact_overlap_is_not_erased(self):
        benchmark = load_benchmark_audit()
        run4 = benchmark["run4"]["independentlyReproducedOverlap"]
        self.assertEqual(run4["exactReferenceOverlapWithTrain"], 112)
        self.assertEqual(run4["exactReferenceOverlapWithValidation"], 11)

    def test_run5_is_answer_disjoint_but_not_document_disjoint(self):
        benchmark = load_benchmark_audit()
        run5 = benchmark["run5"]["independentlyReproducedOverlap"]
        self.assertEqual(run5["exactReferenceOverlapWithTrain"], 0)
        self.assertEqual(run5["exactReferenceOverlapWithValidation"], 0)
        self.assertEqual(run5["sharedSourceDocuments"], 23)
        self.assertEqual(run5["evaluationPromptsFromSharedSourceDocuments"], 214)

    def test_small_metadata_disjoint_slice_is_not_a_full_benchmark(self):
        benchmark = load_benchmark_audit()
        run5 = benchmark["run5"]["independentlyReproducedOverlap"]
        self.assertEqual(run5["metadataSourceDisjointPrompts"], 10)
        self.assertEqual(run5["metadataSourceDisjointUniqueReferenceAnswers"], 5)
        self.assertFalse(benchmark["decision"]["run5CandidateSelectionAllowed"])

    def test_document_disjoint_candidate_pool_is_consistent(self):
        self.assertEqual(validate_candidate_pool(load_candidate_pool()), [])

    def test_each_candidate_pool_protected_flag_fails_when_enabled(self):
        for flag in PROTECTED_FLAGS:
            with self.subTest(flag=flag):
                audit = copy.deepcopy(load_candidate_pool())
                audit["promotion"][flag] = True
                self.assertIn(f"promotion.{flag} must remain false", validate_candidate_pool(audit))

    def test_candidate_pool_rejects_extra_or_missing_policy_keys(self):
        for mutate in ("extra", "missing"):
            audit = copy.deepcopy(load_candidate_pool())
            if mutate == "extra":
                audit["promotion"]["model_serving_allowed"] = True
            else:
                del audit["promotion"]["benchmark_ready"]
            self.assertIn("promotion must contain exactly the six approved policy keys", validate_candidate_pool(audit))

    def test_candidate_pool_rejects_numeric_type_confusion(self):
        for field, value in (("available_chunks", 308.0), ("selected_unique_chunks", True), ("max_chunks_per_document", 16.0)):
            audit = copy.deepcopy(load_candidate_pool())
            audit["candidate_selection"][field] = value
            self.assertTrue(any(f"candidate_selection.{field}" in error for error in validate_candidate_pool(audit)))

    def test_candidate_pool_requires_null_reference_units_and_exact_selection_rule(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["candidate_selection"]["independent_reference_units"] = 221
        audit["candidate_selection"]["max_chunks_per_document"] = 17
        errors = validate_candidate_pool(audit)
        self.assertIn("candidate_selection.independent_reference_units must remain null", errors)
        self.assertIn("candidate_selection.max_chunks_per_document must be exactly 16", errors)

    def test_candidate_pool_rejects_overlap_counter_mutation(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["overlap_audit"]["exact_normalized_chunk_matches_against_training_inputs_or_targets"] = 1
        self.assertIn("overlap_audit.exact_normalized_chunk_matches_against_training_inputs_or_targets must be exact integer zero", validate_candidate_pool(audit))

    def test_candidate_pool_rejects_duplicate_paths_and_hashes(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["documents"][1]["path"] = audit["documents"][0]["path"]
        audit["documents"][1]["sha256"] = audit["documents"][0]["sha256"]
        errors = validate_candidate_pool(audit)
        self.assertTrue(any("duplicate candidate document path" in error for error in errors))
        self.assertTrue(any("duplicate candidate document sha256" in error for error in errors))

    def test_candidate_pool_rejects_noncanonical_paths(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["documents"][0]["path"] = "./docs/FRESH_AI_ASTRA_ARCHITECTURE.md"
        self.assertTrue(any("canonical flat docs/*.md path" in error for error in validate_candidate_pool(audit)))

    def test_candidate_pool_rejects_bad_selection_counts(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["documents"][6]["selected_chunks"] = 17
        self.assertTrue(any("selected_chunks must equal min(candidate_chunks, 16)" in error for error in validate_candidate_pool(audit)))

    def test_candidate_pool_malformed_structures_fail_safely(self):
        self.assertEqual(validate_candidate_pool(None), ["candidate-pool document must be a JSON object"])
        audit = copy.deepcopy(load_candidate_pool())
        audit["documents"] = [None, {"path": 7, "candidate_chunks": "308", "selected_chunks": True}]
        errors = validate_candidate_pool(audit)
        self.assertIn("documents[0] must be an object", errors)
        self.assertIn("documents[1].path must be a canonical flat docs/*.md path", errors)
        self.assertIn("documents[1].candidate_chunks must be a non-negative integer", errors)
        self.assertIn("documents[1].selected_chunks must be a non-negative integer", errors)

    def test_historical_validators_return_errors_not_exceptions(self):
        self.assertTrue(validate_audit(None))
        self.assertTrue(validate_audit({"runs": None}))
        self.assertTrue(validate_audit({"runs": [None]}))
        self.assertTrue(validate_benchmark_audit(None))

    def test_strict_json_rejects_duplicate_keys(self):
        with self.assertRaisesRegex(ValueError, "duplicate JSON key"):
            strict_json_loads('{"promotion":{"benchmark_ready":true,"benchmark_ready":false}}')

    def test_strict_json_rejects_nonstandard_numbers(self):
        for value in ("NaN", "Infinity", "-Infinity"):
            with self.subTest(value=value), self.assertRaisesRegex(ValueError, "non-standard JSON"):
                strict_json_loads('{"metric":' + value + '}')


if __name__ == "__main__":
    unittest.main()
