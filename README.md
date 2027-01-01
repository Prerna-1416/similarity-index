# similarity-index

**NLP plagiarism detection in Python.**

Similarity Index is a small web app and command-line tool that compares plain-text documents and ranks how similar they are using **TF-IDF** weighting and **cosine similarity**. It is built with Flask on the front end and scikit-learn for the text comparison.

Upload two or more `.txt` files, and get a ranked list of every pair plus a full similarity matrix.

## Features

- **Browser interface** with drag-and-drop upload (or the normal file picker).
- **Ranked pair results**: every pair of documents sorted from most to least similar, showing a percentage, the raw 0-1 score, and a bar.
- **Similarity matrix**: a shaded table showing the score for every document pair.
- **Summary stats**: number of documents, number of pairs, and the highest-scoring pair.
- **Built-in demo documents**: three bundled sample texts so you can try the app without uploading anything.
- **Input validation**: clear messages for missing files, non-`.txt` files, files that are not valid UTF-8, empty files, oversized files, duplicate file names, and too few or too many documents.
- **Command-line interface** using the same comparison engine.
- **Reusable Python module** (`similarity.py`) with no Flask dependency.
- **No data storage**: uploaded files are decoded and compared in memory; the app does not save them or keep history.
- **Automated tests** for the comparison logic, input validation, and web routes.

## Requirements

- Python 3.9 or newer
- [Flask](https://flask.palletsprojects.com/) 3.x
- [scikit-learn](https://scikit-learn.org/) 1.3 or newer

The project was tested with Python 3.14.2, Flask 3.1.3, and scikit-learn 1.8.0.

## Setup

```bash
python -m venv .venv
```

Activate the virtual environment.

Windows (PowerShell):

```powershell
.venv\Scripts\Activate.ps1
```

macOS / Linux:

```bash
source .venv/bin/activate
```

Install the dependencies:

```bash
pip install -r requirements.txt
```

## Run the web app

```bash
python app.py
```

Then open <http://127.0.0.1:5000> in your browser.

### Using the interface

1. Add **2 to 20** `.txt` files by dragging them onto the drop zone or clicking it to open the file picker. Selected files are listed with their sizes, and a file is flagged in the list if it is not a `.txt` file or is larger than 1 MB.
2. Click **Compare documents**.
3. The results page shows:
   - **Documents** and **pairs checked** counts.
   - **Highest similarity** with the pair that produced it.
   - **Ranked pairs** from strongest to weakest match, with a percentage, raw score, and bar.
   - **Similarity matrix** with a shaded cell for each pair; the diagonal is marked `-` because a document is not compared with itself.
4. Click **Compare another set** to return to the upload form.

To see the interface without preparing files, click **Try demo documents**. It compares the three files in `demo_docs/`: `solar_energy.txt`, `solar_panels.txt`, and `tomato_garden.txt`. The two solar texts score highest; the tomato-gardening text scores low against both.

### Web limits and error handling

- Accepted files: `.txt` only, decoded as UTF-8 (a leading BOM is accepted).
- Count: 2 to 20 files per comparison.
- Size: up to 1 MB (1,000,000 bytes) per file.
- Request size: up to 25 MiB (26,214,400 bytes) for the whole upload; anything larger returns a friendly error.
- File names must be unique within one comparison. If two uploads share a name, the comparison is rejected with an error.
- File names are reduced to the basename before display, and all names are HTML-escaped in the results.
- Error responses use HTTP 400 for invalid input and HTTP 413 for an oversized request.

The app runs Flask's built-in development server on `127.0.0.1:5000`; it is intended for local use.

## Run from the command line

```bash
python cli.py demo_docs/solar_energy.txt demo_docs/solar_panels.txt demo_docs/tomato_garden.txt
```

Example output:

```text
Compared 3 documents (3 pairs), most similar first:

 63.80%  solar_energy.txt  <->  solar_panels.txt
 21.85%  solar_energy.txt  <->  tomato_garden.txt
 19.16%  solar_panels.txt  <->  tomato_garden.txt
```

- Pass 2 to 20 `.txt` files, each valid UTF-8 and at most 1 MB.
- Only the file's base name is used as its label, so files with the same name in different folders are rejected as duplicates.
- Pairs are sorted from highest to lowest score.
- On invalid input, the script prints an `Error: ...` message to stderr and exits with code 1.

## Use as a Python module

```python
from similarity import Document, compare_documents

result = compare_documents(
    [
        Document("first.txt", "Solar panels convert sunlight into electricity."),
        Document("second.txt", "Photovoltaic panels turn sunlight into electric power."),
        Document("third.txt", "Tomatoes need warm soil and regular watering."),
    ]
)

for pair in result.pairs:
    print(f"{pair.score:.3f}  {pair.first} <-> {pair.second}")

print(result.documents)      # ['first.txt', 'second.txt', 'third.txt']
print(result.matrix[0][1])   # similarity between the first two documents
```

`compare_documents` accepts a sequence of `Document(name, text)` objects and returns a `Comparison` with:

- `documents`: document names in input order.
- `pairs`: `PairScore(first, second, score)` objects sorted from highest to lowest score.
- `matrix`: a square, symmetric list of lists of floats; diagonal entries are `1.0`.
- `pair_count` and `top_pair` convenience properties.

Invalid input raises `ComparisonError` (a subclass of `ValueError`).

## How it works

1. **Read and validate.** Each document is read as UTF-8 text. Files that are not `.txt`, are empty or whitespace-only, are not valid UTF-8, or exceed 1 MB are rejected. At least 2 and at most 20 documents are required.
2. **Vectorize.** All documents in one comparison are passed together to scikit-learn's `TfidfVectorizer` with lowercasing enabled and the token pattern `(?u)\b\w+\b`, so a word is any run of one or more Unicode letters or digits. Term frequency and inverse document frequency (TF-IDF) weights are computed with scikit-learn's defaults; vectors are L2-normalized.
3. **Compare.** Cosine similarity is calculated for every unordered pair of document vectors. Values lie between `0.0` and `1.0`:
   - `0.0` means the two documents share no words at all.
   - `1.0` means their weighted word profiles are identical (for example, duplicate texts, or texts with the same relative word frequencies).
4. **Rank and display.** Pairs are sorted by descending score (ties are ordered by file name). In the ranked pair list, percentages are the score multiplied by 100 and rounded to one decimal place, with the raw score shown next to each percentage. Matrix cells show the score as a whole-number percentage.

Because TF-IDF weights are calculated from the documents in the current comparison, a pair's score can change if you add or remove other documents from the set.

## Project structure

```text
app.py                  Flask app: upload form, validation, result rendering
similarity.py           TF-IDF comparison engine, validation, data classes
cli.py                  Command-line front end
requirements.txt        Flask and scikit-learn
demo_docs/              Bundled demo texts used by "Try demo documents"
  solar_energy.txt
  solar_panels.txt
  tomato_garden.txt
templates/
  index.html            Page template for the upload form and results
static/
  style.css             Styling and responsive layout
  app.js                Drag-and-drop, file list, client-side hints
tests/
  test_similarity.py    Core logic and validation tests
  test_app.py           Flask route and upload tests
LICENSE                 MIT License
.gitignore
README.md
```

## Run the tests

```bash
python -m unittest discover -s tests -v
```

The suite covers scoring behavior, ordering, the similarity matrix, validation limits, the CLI-facing byte validation, and the web routes (including error responses, demo mode, oversized requests, and HTML escaping).

## Limitations

- **Shared words only:** TF-IDF is a bag-of-words representation. The tool looks at which words occur and how often, not their order or meaning. It cannot detect paraphrasing, synonym swapping, sentence reordering, or translation, and it can be fooled by renamed variables, reordered sentences, or added filler text.
- **No stop-word removal or stemming:** Common words are kept and contribute to scores. There is also no lemmatization, so `panel` and `panels` are treated as different words.
- **Scores are not a plagiarism verdict:** A high score means vocabulary overlap, not misconduct. A low score does not clear a document of plagiarism. There is no threshold and no automatic flagging; every pair is shown and a human must interpret the result.
- **No external source checking:** The tool only compares the documents you give it with each other. It does not search the web, academic databases, or any corpus for sources.
- **Scores depend on the comparison set:** TF-IDF weights are recalculated for the documents included, so scores are relative to that set and are not comparable across different uploads.
- **Plain `.txt` files only:** PDF, Word, HTML, code, and other formats are not supported. There is no OCR and no archive handling. Text must be valid UTF-8.
- **Web limits:** Up to 20 documents per comparison and 1 MB per file (25 MiB per HTTP request). Larger collections are rejected; the CLI has the same document-count and per-file limits but no request-size limit.
- **No persistence or accounts:** There is no database, login, saved history, export, or sharing. Uploaded text is processed in memory and not written to disk by the app; restarting the server loses nothing because nothing is stored.
- **Local development server only:** The app uses Flask's built-in server, has no authentication, rate limiting, CSRF protection, or production deployment configuration. Do not expose it directly to the public internet as-is.
- **Synchronous processing:** Each request computes all pairs (up to 190 for 20 documents) in one go; it is designed for small collections, not large batches or concurrent users.
- **Demo content:** The files in `demo_docs/` are short illustrative texts. The interface's hero illustration (including its `87%` badge) is decorative, not a real result.

## License

This project is licensed under the [MIT License](LICENSE).

Copyright (c) 2027 Prerna Pundir
