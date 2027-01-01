"""Command-line front end for Similarity Index."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import Sequence

from similarity import ComparisonError, Document, compare_documents, document_from_bytes


def load_file(path_text: str) -> Document:
    """Read a text file from disk and validate it like an uploaded file."""
    path = Path(path_text)
    try:
        data = path.read_bytes()
    except OSError as exc:
        reason = exc.strerror or str(exc)
        raise ComparisonError(f'Could not read "{path_text}": {reason}.') from exc
    return document_from_bytes(path.name, data)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="similarity-index",
        description="Rank pairwise TF-IDF cosine similarity for two or more .txt files.",
    )
    parser.add_argument(
        "files",
        nargs="+",
        metavar="FILE",
        help="UTF-8 .txt files to compare (2 to 20 files, up to 1 MB each)",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        docs = [load_file(raw_path) for raw_path in args.files]
        result = compare_documents(docs)
    except ComparisonError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    total = len(result.documents)
    print(f"Compared {total} documents ({result.pair_count} pairs), most similar first:")
    print()
    for pair in result.pairs:
        print(f"{pair.score * 100:6.2f}%  {pair.first}  <->  {pair.second}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
