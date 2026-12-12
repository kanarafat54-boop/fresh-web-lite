import unittest

from fresh_dataset_integrity import assign_splits, audit_splits


def row(example_id, input_text, target_text, metadata=None):
    return {
        "id": example_id,
        "input": input_text,
        "target": target_text,
        "metadata": metadata or {},
    }


class FreshDatasetIntegrityTests(unittest.TestCase):
    def test_same_input_with_multiple_labels_is_kept_in_one_split(self):
        rows = [
            row("a", "What is Fresh AI?", "First valid answer."),
            row("b", "  WHAT IS FRESH AI? ", "Second valid answer."),
            row("c", "Explain vector search.", "Vector search retrieves semantically related records."),
            row("d", "Explain deterministic testing.", "Deterministic tests produce repeatable outcomes."),
            row("e", "What is data provenance?", "Data provenance records origin and transformations."),
            row("f", "What is least privilege?", "Least privilege grants only necessary permissions."),
        ]
        splits, report = assign_splits(rows)
        placements = {
            item["id"]: split_name
            for split_name, split_rows in splits.items()
            for item in split_rows
        }
        self.assertEqual(placements["a"], placements["b"])
        self.assertEqual(report["status"], "pass")
        self.assertEqual(report["exactLeakageCount"], 0)
        self.assertEqual(report["nearDuplicateCount"], 0)

    def test_both_source_lineage_identifiers_are_grouped(self):
        rows = [
            row("lineage-a", "Prompt A", "Answer A", {"sourceGroupId": "group-a", "sourceDocumentId": "document-a"}),
            row("lineage-b", "Prompt B", "Answer B", {"sourceGroupId": "group-b", "sourceDocumentId": "document-a"}),
            row("lineage-c", "Prompt C", "Answer C", {"sourceGroupId": "group-b", "sourceDocumentId": "document-b"}),
            row("lineage-d", "Prompt D", "Answer D", {"sourceGroupId": "group-d"}),
            row("lineage-e", "Prompt E", "Answer E", {"sourceGroupId": "group-e"}),
        ]
        splits, report = assign_splits(rows)
        placements = {item["id"]: name for name, values in splits.items() for item in values}
        self.assertEqual(placements["lineage-a"], placements["lineage-b"])
        self.assertEqual(placements["lineage-b"], placements["lineage-c"], "transitive source identifiers must remain in one split")
        self.assertEqual(report["sourceGroupOverlapCount"], 0)

    def test_near_duplicate_examples_are_grouped_before_split_assignment(self):
        first = (
            "Please explain the reliable procedure for validating a training dataset before "
            "model evaluation. Preserve every distinct label and prevent contamination across "
            "protected evaluation splits."
        )
        second = first.replace("reliable procedure", "reliable process")
        rows = [
            row("near-a", first, "First distinct answer."),
            row("near-b", second, "Second distinct answer."),
            row("other-c", "An unrelated prompt about software testing.", "A distinct response."),
            row("other-d", "A separate question about database indexes.", "Another distinct response."),
            row("other-e", "Explain network latency in simple terms.", "Latency is elapsed time."),
        ]
        splits, report = assign_splits(rows)
        placements = {item["id"]: name for name, values in splits.items() for item in values}
        self.assertEqual(placements["near-a"], placements["near-b"])
        self.assertEqual(report["nearDuplicateCount"], 0)

    def test_protected_test_examples_are_pinned_to_test(self):
        rows = [
            row("train-a", "Unique prompt A", "Unique answer A"),
            row("train-b", "Unique prompt B", "Unique answer B"),
            row("train-c", "Unique prompt C", "Unique answer C"),
            row("train-d", "Unique prompt D", "Unique answer D"),
            row("train-e", "Unique prompt E", "Unique answer E"),
            row("protected", "Protected evaluation prompt", "Protected evaluation answer", {"protectedSplit": "test"}),
        ]
        splits, report = assign_splits(rows)
        self.assertIn("protected", {item["id"] for item in splits["test"]})
        self.assertNotIn("protected", {item["id"] for item in splits["train"]})
        self.assertEqual(report["protectedTestViolationCount"], 0)

    def test_exact_normalized_input_leakage_fails(self):
        train = row("train-1", "Same question text", "Train answer.")
        test = row("test-1", "  SAME QUESTION TEXT  ", "Different test answer.")
        with self.assertRaisesRegex(ValueError, "exact=1") as raised:
            audit_splits({"train": [train], "validation": [], "test": [test]})
        self.assertEqual(raised.exception.report["exactLeakageCount"], 1)

    def test_cross_field_prompt_answer_leakage_fails(self):
        train = row("train-1", "A shared phrase used as a prompt", "A different answer.")
        test = row("test-1", "Another prompt.", "A shared phrase used as a prompt")
        with self.assertRaisesRegex(ValueError, "exact=1") as raised:
            audit_splits({"train": [train], "validation": [], "test": [test]})
        self.assertEqual(raised.exception.report["exactLeakage"][0]["field"], "cross-field")

    def test_near_duplicate_leakage_fails(self):
        first = (
            "Please explain the reliable procedure for validating a training dataset before "
            "model evaluation. Preserve every distinct label and prevent contamination across "
            "protected evaluation splits."
        )
        second = first.replace("reliable procedure", "reliable process")
        train = row("train-1", first, "Train answer.")
        test = row("test-1", second, "Different test answer.")
        with self.assertRaisesRegex(ValueError, "near=1") as raised:
            audit_splits({"train": [train], "validation": [], "test": [test]})
        self.assertEqual(raised.exception.report["nearDuplicateCount"], 1)

    def test_protected_test_example_cannot_be_in_training(self):
        protected = row(
            "protected-1",
            "A held-out benchmark prompt.",
            "A held-out benchmark answer.",
            {"protectedSplit": "test"},
        )
        with self.assertRaisesRegex(ValueError, "protectedTest=1") as raised:
            audit_splits({"train": [protected], "validation": [], "test": []})
        self.assertEqual(raised.exception.report["protectedTestViolationCount"], 1)

    def test_source_group_overlap_fails_closed(self):
        train = row("train-1", "Question one", "Answer one", {"sourceGroupId": "doc-7"})
        test = row("test-1", "Question two", "Answer two", {"sourceGroupId": "doc-7"})
        with self.assertRaisesRegex(ValueError, "sourceGroup=1") as raised:
            audit_splits({"train": [train], "validation": [], "test": [test]})
        self.assertEqual(raised.exception.report["sourceGroupOverlapCount"], 1)
        self.assertEqual(raised.exception.report["sourceGroupOverlaps"]["sourceGroupId:doc-7"], ["test", "train"])

    def test_source_document_id_overlap_is_detected_when_group_ids_differ(self):
        train = row("train-doc", "Question one", "Answer one", {"sourceGroupId": "group-a", "sourceDocumentId": "document-shared"})
        test = row("test-doc", "Question two", "Answer two", {"sourceGroupId": "group-b", "sourceDocumentId": "document-shared"})
        with self.assertRaisesRegex(ValueError, "sourceGroup=1") as raised:
            audit_splits({"train": [train], "validation": [], "test": [test]})
        self.assertEqual(raised.exception.report["sourceGroupOverlapCount"], 1)
        self.assertEqual(raised.exception.report["sourceGroupOverlaps"]["sourceDocumentId:document-shared"], ["test", "train"])

    def test_different_source_identifier_namespaces_do_not_collide(self):
        train = row("train-namespace", "Question one", "Answer one", {"sourceGroupId": "shared-id"})
        test = row("test-namespace", "Question two", "Answer two", {"sourceDocumentId": "shared-id"})
        report = audit_splits({"train": [train], "validation": [], "test": [test]})
        self.assertEqual(report["sourceGroupOverlapCount"], 0)

    def test_same_source_document_is_assigned_to_one_split(self):
        rows = [
            row("a", "Prompt A", "Answer A", {"sourceGroupId": "doc-shared"}),
            row("b", "Prompt B", "Answer B", {"sourceGroupId": "doc-shared"}),
            row("c", "Prompt C", "Answer C", {"sourceGroupId": "doc-c"}),
            row("d", "Prompt D", "Answer D", {"sourceGroupId": "doc-d"}),
            row("e", "Prompt E", "Answer E", {"sourceGroupId": "doc-e"}),
        ]
        splits, report = assign_splits(rows)
        placements = {item["id"]: name for name, values in splits.items() for item in values}
        self.assertEqual(placements["a"], placements["b"])
        self.assertEqual(report["sourceGroupOverlapCount"], 0)


if __name__ == "__main__":
    unittest.main()
