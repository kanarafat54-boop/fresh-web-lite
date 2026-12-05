import copy
import unittest

from training.audit_fresh_run_evidence import (
    load_audit,
    load_benchmark_audit,
    validate_audit,
    validate_benchmark_audit,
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


if __name__ == "__main__":
    unittest.main()
