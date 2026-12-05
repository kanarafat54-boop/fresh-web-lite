import copy
import unittest

from training.audit_fresh_run_evidence import (
    load_audit,
    load_benchmark_audit,
    validate_audit,
    validate_benchmark_audit,
)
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
        self.assertIn(
            "Run 5 task quality must not be inferred from technical gates",
            validate_audit(audit),
        )

    def test_run4_leaky_reference_label_is_required(self):
        audit = copy.deepcopy(load_audit())
        run4 = next(item for item in audit["runs"] if item["run"] == 4)
        run4["evaluation"]["label"] = "candidate"
        self.assertIn("Run 4 must retain its leaky-reference label", validate_audit(audit))

    def test_shared_benchmark_is_identical_and_paired_by_reference(self):
        benchmark = load_benchmark_audit()
        self.assertEqual(benchmark["benchmark"]["rows"], 224)
        self.assertEqual(benchmark["benchmark"]["uniqueReferenceAnswers"], 112)
        self.assertEqual(benchmark["benchmark"]["sha256"],
                         "5b032f54e6ce05bc00f2737829b1c8221174b8dfc371aaf461c47f1aee697c26")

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
        audit = load_candidate_pool()
        self.assertEqual(validate_candidate_pool(audit), [])

    def test_each_candidate_pool_protected_flag_fails_when_enabled(self):
        for flag in PROTECTED_FLAGS:
            with self.subTest(flag=flag):
                audit = copy.deepcopy(load_candidate_pool())
                audit["promotion"][flag] = True
                self.assertIn(
                    f"promotion.{flag} must remain false",
                    validate_candidate_pool(audit),
                )

    def test_candidate_pool_rejects_wrong_schema_and_status(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["schema"] = "unexpected"
        audit["status"] = "benchmark-ready"
        errors = validate_candidate_pool(audit)
        self.assertIn("unexpected candidate-pool schema", errors)
        self.assertIn("candidate-pool status must remain candidate-pool-only", errors)

    def test_candidate_pool_requires_exactly_221_selected_chunks(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["candidate_selection"]["selected_unique_chunks"] = 220
        self.assertIn("selected_unique_chunks must remain 221", validate_candidate_pool(audit))

    def test_candidate_pool_rejects_duplicate_document_paths(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["documents"][1]["path"] = audit["documents"][0]["path"]
        self.assertTrue(any("duplicate candidate document path" in error
                            for error in validate_candidate_pool(audit)))

    def test_candidate_pool_malformed_or_missing_fields_fail_safely(self):
        self.assertEqual(
            validate_candidate_pool(None),
            ["candidate-pool document must be a JSON object"],
        )
        self.assertTrue(validate_candidate_pool({"schema": ""}))
        audit = copy.deepcopy(load_candidate_pool())
        del audit["candidate_selection"]
        del audit["promotion"]
        del audit["documents"]
        errors = validate_candidate_pool(audit)
        self.assertIn("candidate_selection must be an object", errors)
        self.assertIn("documents must be an array", errors)
        self.assertIn("promotion must be an object", errors)

    def test_candidate_pool_wrong_field_types_fail_without_exceptions(self):
        audit = copy.deepcopy(load_candidate_pool())
        audit["candidate_selection"] = []
        audit["documents"] = [None, {"path": 7, "candidate_chunks": "308", "selected_chunks": True}]
        audit["promotion"] = []
        errors = validate_candidate_pool(audit)
        self.assertIn("candidate_selection must be an object", errors)
        self.assertIn("candidate documents array must contain exactly 20 entries", errors)
        self.assertIn("documents[0] must be an object", errors)
        self.assertIn("promotion must be an object", errors)


if __name__ == "__main__":
    unittest.main()
