"""Unit tests for answer-level Fresh evaluation leakage detection."""
import unittest

from audit_fresh_eval_leakage import audit_rows, normalize_answer


class FreshEvalLeakageTests(unittest.TestCase):
    def test_removes_docs_provenance_and_normalizes_unicode(self):
        self.assertEqual(
            normalize_answer('Per docs/a.md (Guide), section "Intro":  ＨＥＬＬＯ   World '),
            "hello world",
        )

    def test_disjoint_answers_and_questions_pass(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Explain alpha", "target": "Alpha is distinct."}],
            [{"id": "eval-1", "input": "Describe beta", "reference": "Beta is separate."}],
        )
        self.assertTrue(result["passed"])
        self.assertEqual(result["answerOverlapCount"], 0)
        self.assertEqual(result["questionOverlapCount"], 0)

    def test_same_answer_with_different_question_fails(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Question A", "target": "Per docs/a.md (Guide), section \"A\": Shared answer."}],
            [{"id": "eval-2", "input": "Question B", "reference": "Shared   answer."}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["answerOverlapCount"], 1)

    def test_recall_answer_in_validation_fails(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Question A", "target": "Train answer."}],
            [{"id": "eval-2", "input": "Question B", "reference": "Held-out reference."}],
            [{"id": "val-1", "input": "Question C", "target": "Held-out reference."}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["validationAnswerOverlapCount"], 1)

    def test_same_question_with_different_answer_fails(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Same question", "target": "Train answer."}],
            [{"id": "eval-2", "input": "Same question", "reference": "Eval answer."}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["questionOverlapCount"], 1)

    def test_duplicate_evaluation_answers_fail_as_non_independent_prompts(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Train question", "target": "Train answer."}],
            [
                {"id": "eval-1", "input": "Question one", "reference": "Same held-out answer."},
                {"id": "eval-2", "input": "Question two", "reference": "Same held-out answer."},
            ],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["duplicateEvaluationPromptCount"], 1)
        self.assertEqual(result["uniqueEvaluationAnswers"], 1)

    def test_record_id_overlap_fails(self):
        result = audit_rows(
            [{"id": "shared-id", "input": "Train question", "target": "Train answer."}],
            [{"id": "shared-id", "input": "Eval question", "reference": "Eval answer."}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["evaluationRecordIdOverlapCount"], 1)

    def test_source_document_overlap_fails(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Train question", "target": "Train answer.", "metadata": {"source": "docs/shared.md"}}],
            [{"id": "eval-1", "input": "Eval question", "reference": "Eval answer.", "source": "docs/shared.md"}],
        )
        self.assertFalse(result["passed"])
        self.assertTrue(result["sourceGroupAuditApplicable"])
        self.assertEqual(result["sourceGroupOverlapCount"], 1)

    def test_disjoint_source_documents_pass(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Train question", "target": "Train answer.", "metadata": {"source": "docs/train.md"}}],
            [{"id": "eval-1", "input": "Eval question", "reference": "Eval answer.", "source": "docs/eval.md"}],
        )
        self.assertTrue(result["passed"])
        self.assertEqual(result["sourceGroupOverlapCount"], 0)

    def test_explicit_contamination_flag_fails(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Train question", "target": "Train answer."}],
            [{"id": "eval-1", "input": "Eval question", "reference": "Eval answer.", "metadata": {"contaminated": True}}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["contaminationFlagCount"], 1)

    def test_missing_required_fields_fail(self):
        result = audit_rows(
            [{"id": "train-1", "input": "Train question", "target": "Train answer."}],
            [{"id": "eval-1", "input": "", "reference": "Eval answer."}],
        )
        self.assertFalse(result["passed"])
        self.assertEqual(result["invalidRowCount"], 1)


if __name__ == "__main__":
    unittest.main()
