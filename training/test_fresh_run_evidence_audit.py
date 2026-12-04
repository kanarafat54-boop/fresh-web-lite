import copy
import unittest

from training.audit_fresh_run_evidence import load_audit, validate_audit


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


if __name__ == "__main__":
    unittest.main()
