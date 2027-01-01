"""Unit tests for the core comparison logic."""

from __future__ import annotations

import unittest

from similarity import (
    MAX_DOCUMENTS,
    MAX_FILE_BYTES,
    ComparisonError,
    Document,
    compare_documents,
    document_from_bytes,
)


class CompareDocumentsTests(unittest.TestCase):
    def test_identical_documents_score_one(self):
        result = compare_documents(
            [Document("a.txt", "alpha beta gamma"), Document("b.txt", "alpha beta gamma")]
        )
        self.assertEqual(result.pair_count, 1)
        self.assertAlmostEqual(result.pairs[0].score, 1.0, places=6)
        self.assertAlmostEqual(result.top_pair.score, 1.0, places=6)
        self.assertEqual(result.documents, ["a.txt", "b.txt"])

    def test_documents_with_no_shared_words_score_zero(self):
        result = compare_documents(
            [Document("a.txt", "alpha beta"), Document("b.txt", "gamma delta")]
        )
        self.assertEqual(result.pairs[0].score, 0.0)

    def test_single_character_words_are_counted(self):
        result = compare_documents([Document("a.txt", "a b"), Document("b.txt", "a b")])
        self.assertAlmostEqual(result.pairs[0].score, 1.0, places=6)

    def test_pairs_are_sorted_from_most_to_least_similar(self):
        docs = [
            Document("a.txt", "red apple sweet fruit"),
            Document("b.txt", "red apple sweet fruit"),
            Document("c.txt", "engine wheel brake road"),
        ]
        result = compare_documents(docs)
        self.assertEqual(result.pair_count, 3)
        self.assertEqual((result.pairs[0].first, result.pairs[0].second), ("a.txt", "b.txt"))
        self.assertEqual(result.pairs[0].score, max(pair.score for pair in result.pairs))
        scores = [pair.score for pair in result.pairs]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_matrix_is_symmetric_with_ones_on_the_diagonal(self):
        docs = [
            Document("a.txt", "solar panels convert sunlight to electricity"),
            Document("b.txt", "sunlight powers solar panels"),
            Document("c.txt", "tomatoes need warm soil and water"),
        ]
        result = compare_documents(docs)
        for i in range(3):
            self.assertAlmostEqual(result.matrix[i][i], 1.0, places=6)
            for j in range(3):
                self.assertAlmostEqual(result.matrix[i][j], result.matrix[j][i], places=6)

    def test_uppercase_and_lowercase_are_treated_the_same(self):
        result = compare_documents(
            [Document("a.txt", "Solar Panels"), Document("b.txt", "solar panels")]
        )
        self.assertAlmostEqual(result.pairs[0].score, 1.0, places=6)

    def test_related_text_scores_well_above_unrelated_text(self):
        related = compare_documents(
            [
                Document(
                    "a.txt",
                    "Solar panels convert sunlight into electricity and lower household bills over time. "
                    "They also reduce carbon emissions from power plants.",
                ),
                Document(
                    "b.txt",
                    "Solar panels turn sunlight into electricity and lower household power bills over time. "
                    "They also cut carbon emissions from power plants.",
                ),
            ]
        )
        unrelated = compare_documents(
            [
                Document("a.txt", "The quiet brown fox slept beside the river bank all morning."),
                Document("b.txt", "Investors welcomed lower inflation and steady interest rates today."),
            ]
        )
        self.assertGreater(related.top_pair.score, 0.5)
        self.assertLess(unrelated.top_pair.score, 0.05)
        self.assertTrue(related.top_pair.shared_terms)
        for term in related.top_pair.shared_terms:
            self.assertIsInstance(term, str)
            self.assertTrue(term)
        self.assertIn("power", related.top_pair.shared_terms)

    def test_requires_at_least_two_documents(self):
        with self.assertRaisesRegex(ComparisonError, "at least 2"):
            compare_documents([Document("only.txt", "some words")])

    def test_rejects_more_than_maximum_documents(self):
        docs = [Document(f"doc-{i}.txt", "shared words here") for i in range(MAX_DOCUMENTS + 1)]
        with self.assertRaisesRegex(ComparisonError, "At most"):
            compare_documents(docs)

    def test_rejects_duplicate_names(self):
        docs = [Document("same.txt", "alpha beta"), Document("same.txt", "gamma delta")]
        with self.assertRaisesRegex(ComparisonError, "unique name"):
            compare_documents(docs)

    def test_rejects_empty_document(self):
        docs = [Document("a.txt", "alpha beta"), Document("b.txt", "   \n\t ")]
        with self.assertRaisesRegex(ComparisonError, "empty"):
            compare_documents(docs)

    def test_rejects_documents_without_words(self):
        docs = [Document("a.txt", "--- ??? !!!"), Document("b.txt", "...")]
        with self.assertRaisesRegex(ComparisonError, "do not contain any words"):
            compare_documents(docs)


class DocumentFromBytesTests(unittest.TestCase):
    def test_reads_utf8_and_strips_bom(self):
        doc = document_from_bytes("notes.txt", "\ufeffhéllo wörld".encode("utf-8"))
        self.assertEqual(doc.name, "notes.txt")
        self.assertEqual(doc.text, "héllo wörld")

    def test_accepts_uppercase_extension(self):
        doc = document_from_bytes("NOTES.TXT", b"hello")
        self.assertEqual(doc.name, "NOTES.TXT")

    def test_rejects_other_extensions(self):
        with self.assertRaisesRegex(ComparisonError, "not a .txt file"):
            document_from_bytes("notes.pdf", b"hello")

    def test_rejects_invalid_utf8(self):
        with self.assertRaisesRegex(ComparisonError, "not valid UTF-8"):
            document_from_bytes("notes.txt", b"\xff\xfe\xfa")

    def test_rejects_files_over_size_limit(self):
        with self.assertRaisesRegex(ComparisonError, "larger than 1 MB"):
            document_from_bytes("big.txt", b"a" * (MAX_FILE_BYTES + 1))

    def test_accepts_files_at_size_limit(self):
        doc = document_from_bytes("limit.txt", b"a" * MAX_FILE_BYTES)
        self.assertEqual(len(doc.text), MAX_FILE_BYTES)

    def test_rejects_blank_name(self):
        with self.assertRaisesRegex(ComparisonError, "missing its name"):
            document_from_bytes("   ", b"hello")


if __name__ == "__main__":
    unittest.main()
