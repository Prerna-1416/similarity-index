"""Flask web interface for Similarity Index."""

from __future__ import annotations

from pathlib import Path

from flask import Flask, render_template, request
from werkzeug.exceptions import RequestEntityTooLarge

from similarity import (
    MAX_DOCUMENTS,
    MAX_FILE_BYTES,
    Comparison,
    ComparisonError,
    Document,
    compare_documents,
    document_from_bytes,
)

BASE_DIR = Path(__file__).resolve().parent
DEMO_DIR = BASE_DIR / "demo_docs"
MAX_REQUEST_BYTES = 25 * 1024 * 1024

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_REQUEST_BYTES


def load_demo_documents() -> list[Document]:
    """Load the bundled example texts for the demo button."""
    docs = []
    for path in sorted(DEMO_DIR.glob("*.txt")):
        docs.append(Document(name=path.name, text=path.read_text(encoding="utf-8-sig")))
    if not docs:
        raise ComparisonError("No demo documents are available.")
    return docs


def load_uploaded_documents() -> list[Document]:
    """Read and validate files from the multipart upload."""
    uploads = [item for item in request.files.getlist("files") if item and item.filename]
    if not uploads:
        raise ComparisonError("Choose at least two .txt files to compare, or try the demo documents.")
    if len(uploads) > MAX_DOCUMENTS:
        raise ComparisonError(f"Upload at most {MAX_DOCUMENTS} files at a time.")

    docs: list[Document] = []
    for upload in uploads:
        # Some browsers include a path; keep only the final file name.
        name = upload.filename.replace("\\", "/").rsplit("/", 1)[-1].strip()
        # Read one byte past the limit so oversized files are detected precisely.
        data = upload.read(MAX_FILE_BYTES + 1)
        docs.append(document_from_bytes(name, data))
    return docs


def render_index(
    *,
    result: Comparison | None = None,
    error: str | None = None,
    status: int = 200,
):
    return (
        render_template(
            "index.html",
            result=result,
            error=error,
            max_documents=MAX_DOCUMENTS,
            max_file_mb=MAX_FILE_BYTES // 1_000_000,
        ),
        status,
    )


@app.get("/")
def index():
    return render_index()


@app.post("/compare")
def compare():
    mode = request.form.get("mode", "upload")
    try:
        documents = load_demo_documents() if mode == "demo" else load_uploaded_documents()
        result = compare_documents(documents)
    except ComparisonError as exc:
        return render_index(error=str(exc), status=400)
    return render_index(result=result)


@app.errorhandler(RequestEntityTooLarge)
def handle_too_large(_error):
    return render_index(
        error=(
            f"The upload is too large. Upload at most {MAX_DOCUMENTS} .txt files "
            f"of up to {MAX_FILE_BYTES // 1_000_000} MB each."
        ),
        status=413,
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
