"""Core TF-IDF document comparison logic for Similarity Index.

The comparison blends three TF-IDF cosine signals:

* 55% word profile: lowercased unigrams, English stop words removed,
  sublinear term frequency.
* 15% phrase profile: lowercased bigrams, English stop words removed,
  sublinear term frequency.
* 30% character profile: 4-5 character n-grams inside non-stop words, which
  picks up word-form variants such as "panel" / "panels" or "convert" /
  "converting" while avoiding noise from short, coincidental syllables.

If one of the secondary signals has no usable features for a set of very short
documents, the remaining signals are re-weighted so the final score still lies
between 0 and 1. The functions here are independent of the web interface.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Sequence

import numpy as np
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS, TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

MIN_DOCUMENTS = 2
MAX_DOCUMENTS = 20
MAX_FILE_BYTES = 1_000_000  # 1 MB per document

WORD_WEIGHT = 0.55
PHRASE_WEIGHT = 0.15
CHAR_WEIGHT = 0.30
SHARED_TERM_LIMIT = 4

# Match runs of letters/digits of any length so one-character words still count.
TOKEN_PATTERN = r"(?u)\b\w+\b"
_WORD_RE = re.compile(TOKEN_PATTERN)
CHAR_NGRAM_RANGE = (4, 5)


class ComparisonError(ValueError):
    """Raised when documents cannot be compared as supplied."""


@dataclass(frozen=True)
class Document:
    """A single named text document."""

    name: str
    text: str


@dataclass(frozen=True)
class PairScore:
    """Cosine similarity for one unordered pair of documents."""

    first: str
    second: str
    score: float
    shared_terms: tuple[str, ...] = ()


@dataclass(frozen=True)
class Comparison:
    """Result of comparing a set of documents."""

    documents: list[str]
    pairs: list[PairScore]
    matrix: list[list[float]]

    @property
    def pair_count(self) -> int:
        return len(self.pairs)

    @property
    def top_pair(self) -> PairScore:
        return self.pairs[0]


def document_from_bytes(filename: str, data: bytes) -> Document:
    """Validate raw uploaded bytes and turn them into a Document."""
    name = filename.strip()
    if not name:
        raise ComparisonError("A file is missing its name.")
    if not name.lower().endswith(".txt"):
        raise ComparisonError(f'"{name}" is not a .txt file. Only plain .txt files are supported.')
    if len(data) > MAX_FILE_BYTES:
        raise ComparisonError(f'"{name}" is larger than 1 MB.')
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ComparisonError(f'"{name}" is not valid UTF-8 text.') from exc
    return Document(name=name, text=text)


def _word_similarity(texts: list[str], ngram_range: tuple[int, int], *, required: bool):
    """Return (vectorizer, matrix, similarity) for word n-grams.

    Stop words are removed when possible. If that leaves no features at all,
    the same n-gram model is retried without stop-word removal.
    """
    for stop_words in ("english", None):
        vectorizer = TfidfVectorizer(
            lowercase=True,
            token_pattern=TOKEN_PATTERN,
            ngram_range=ngram_range,
            sublinear_tf=True,
            stop_words=stop_words,
        )
        try:
            matrix = vectorizer.fit_transform(texts)
        except ValueError:
            continue
        return vectorizer, matrix, cosine_similarity(matrix)

    if required:
        raise ComparisonError("The documents do not contain any words to compare.")
    return None


def _character_similarity(texts: list[str]):
    """Return character n-gram cosine similarity, or None if unavailable."""
    vectorizer = TfidfVectorizer(
        analyzer=_char_ngrams,
        lowercase=False,
        sublinear_tf=True,
    )
    try:
        matrix = vectorizer.fit_transform(texts)
    except ValueError:
        return None
    return cosine_similarity(matrix)


def _char_ngrams(text: str) -> list[str]:
    """Return character n-grams for non-stop words, padded per word."""
    words = [word for word in _WORD_RE.findall(text.lower()) if word not in ENGLISH_STOP_WORDS]
    if not words:
        words = _WORD_RE.findall(text.lower())
    grams: list[str] = []
    for word in words:
        padded = f" {word} "
        for size in range(CHAR_NGRAM_RANGE[0], CHAR_NGRAM_RANGE[1] + 1):
            grams.extend(padded[index : index + size] for index in range(len(padded) - size + 1))
    return grams


def _top_shared_terms(
    word_vectors: np.ndarray,
    feature_names: np.ndarray,
    first_index: int,
    second_index: int,
    limit: int = SHARED_TERM_LIMIT,
) -> tuple[str, ...]:
    """Return the strongest word terms shared by two documents."""
    shared = np.minimum(word_vectors[first_index], word_vectors[second_index])
    if not shared.any():
        return ()

    order = np.argsort(-shared)
    terms: list[str] = []
    for index in order:
        weight = float(shared[index])
        if weight <= 1e-9:
            break
        term = str(feature_names[index])
        if term not in terms:
            terms.append(term)
        if len(terms) >= limit:
            break
    return tuple(terms)


def compare_documents(documents: Sequence[Document]) -> Comparison:
    """Compare documents pairwise using blended TF-IDF cosine similarity.

    Pairs are returned from most to least similar. Raises ComparisonError for
    unusable input such as too few documents, duplicate names, or empty text.
    """
    docs = list(documents)
    if len(docs) < MIN_DOCUMENTS:
        raise ComparisonError(f"Add at least {MIN_DOCUMENTS} documents to compare.")
    if len(docs) > MAX_DOCUMENTS:
        raise ComparisonError(f"At most {MAX_DOCUMENTS} documents can be compared at once.")

    names = [doc.name for doc in docs]
    if any(not name.strip() for name in names):
        raise ComparisonError("Every document needs a name.")
    if len(set(names)) != len(names):
        raise ComparisonError("Every document needs a unique name; duplicate file names were found.")

    texts = [doc.text for doc in docs]
    for doc in docs:
        if not doc.text.strip():
            raise ComparisonError(f'"{doc.name}" is empty. Add some text to compare.')

    word_result = _word_similarity(texts, (1, 1), required=True)
    word_vectorizer, word_matrix, word_similarity = word_result

    phrase_result = _word_similarity(texts, (2, 2), required=False)
    phrase_similarity = phrase_result[2] if phrase_result is not None else None
    char_similarity = _character_similarity(texts)

    signals = [
        (WORD_WEIGHT, word_similarity),
        (PHRASE_WEIGHT, phrase_similarity),
        (CHAR_WEIGHT, char_similarity),
    ]
    active = [(weight, matrix) for weight, matrix in signals if matrix is not None]
    total_weight = sum(weight for weight, _ in active)
    similarity = sum(weight * matrix for weight, matrix in active) / total_weight

    word_dense = word_matrix.toarray()
    feature_names = word_vectorizer.get_feature_names_out()

    document_count = len(docs)
    pairs: list[PairScore] = []
    matrix = [[0.0] * document_count for _ in range(document_count)]
    for i in range(document_count):
        for j in range(i + 1, document_count):
            score = float(min(1.0, max(0.0, similarity[i, j])))
            matrix[i][j] = score
            matrix[j][i] = score
            pairs.append(
                PairScore(
                    first=names[i],
                    second=names[j],
                    score=score,
                    shared_terms=_top_shared_terms(word_dense, feature_names, i, j),
                )
            )
    for i in range(document_count):
        matrix[i][i] = 1.0

    pairs.sort(key=lambda pair: (-pair.score, pair.first.casefold(), pair.second.casefold()))
    return Comparison(documents=names, pairs=pairs, matrix=matrix)
