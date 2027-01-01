"""Core TF-IDF document comparison logic for Similarity Index.

The functions here are independent of the web interface: they turn Document
objects into a ranked list of pairwise similarity scores plus a full
similarity matrix.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Sequence

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

MIN_DOCUMENTS = 2
MAX_DOCUMENTS = 20
MAX_FILE_BYTES = 1_000_000  # 1 MB per document

# Match runs of letters/digits of any length so one-character words still count.
TOKEN_PATTERN = r"(?u)\b\w+\b"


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


def compare_documents(documents: Sequence[Document]) -> Comparison:
    """Compare documents pairwise using TF-IDF cosine similarity.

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

    vectorizer = TfidfVectorizer(lowercase=True, token_pattern=TOKEN_PATTERN)
    try:
        tfidf = vectorizer.fit_transform(texts)
    except ValueError as exc:
        raise ComparisonError("The documents do not contain any words to compare.") from exc

    similarity = cosine_similarity(tfidf)

    pairs: list[PairScore] = []
    for i in range(len(docs)):
        for j in range(i + 1, len(docs)):
            pairs.append(PairScore(names[i], names[j], float(similarity[i, j])))
    pairs.sort(key=lambda pair: (-pair.score, pair.first.casefold(), pair.second.casefold()))

    matrix = [[float(value) for value in row] for row in similarity]
    return Comparison(documents=names, pairs=pairs, matrix=matrix)
