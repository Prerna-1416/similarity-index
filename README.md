# similarity-index

**NLP plagiarism detection in Python.**

Similarity Index is a small web app and command-line tool that compares plain-text documents and ranks how similar they are using a blended **TF-IDF** model and **cosine similarity**. It is built with Flask on the front end and scikit-learn for the text comparison.

Upload two or more `.txt` files, and get a ranked list of every pair, the shared words behind each score, and a full similarity matrix. The browser interface uses a crisp blue-and-cream contrast theme with interactive 3D snow-capped cards, a layered aurora and moving formula backdrop, a seasonal animated sky, and a collectible snow mini-game in winter.

## Features

- **Add files cumulatively**: drop files in several rounds or use **Add another file** without losing the files already selected. Duplicate selections are skipped, and each selected file can be removed individually.
- **Blue-and-cream contrast UI**: deep navy ink and cobalt accents sit on warm cream surfaces. In winter, thick softly shaded 3D snow slowly accumulates along card edges, can be brushed away along the cursor path, and falls off in strips when a card is clicked.
- **Layered animated backdrop**: drifting aurora ribbons, soft glowing orbs, a breathing winter glow, a perspective math grid, and frosted-glass cosine similarity, TF-IDF, L2 normalization, and Jaccard formula chips sit behind the app. They stay decorative and never interfere with clicks or reading.
- **Browser interface** with drag-and-drop upload, a standard file picker, and client-side hints for invalid files before submitting.
- **Seasonal backdrop**: March-May shows sunlight and drifting petals, June-August shows golden sunlight, September shows falling leaves, and October-February shows light snowfall. The month and weather label are intentionally not displayed in the page chrome.
- **Winter snow catcher**: during October-February, tap falling snowflakes to pack a snow pile. Fill it with 12 flakes, then tap the full pile to clear it with a burst and a **Snow cleared!** pop-up heading. The game dock can be minimized, and its state is remembered in the browser.
- **Animated results**: a top-match spotlight with custom blue-and-cream artwork, an animated percentage ring, summary stat cards, staggered pair bars, and a shaded similarity matrix.
- **Card hover effects**: main cards lift gently on hover with a deeper blue-tinted shadow. Winter card snow also follows the pointer: moving across the cap brushes a soft crumb-filled trail through it.
- **Ranked pair results**: every pair of documents sorted from most to least similar, showing a percentage, the raw 0-1 score, a bar, and up to four of the strongest shared words.
- **Built-in demo documents**: three bundled sample texts so you can try the app without uploading anything.
- **Input validation**: clear messages for missing files, non-`.txt` files, files that are not valid UTF-8, empty files, oversized files, duplicate file names, and too few or too many documents.
- **Command-line interface** using the same comparison engine.
- **Reusable Python module** (`similarity.py`) with no Flask dependency.
- **No data storage**: uploaded files are decoded and compared in memory; the app does not save them or keep history.
- **Accessibility and motion**: meaningful controls are keyboard-friendly, the snow pile is a real button, and `prefers-reduced-motion` switches the backdrop and results to static fallbacks.
- **Automated tests** for the comparison logic, input validation, seasonal rendering, and web routes.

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

1. Add **2 to 20** `.txt` files by dragging them onto the drop zone or clicking it to open the file picker. You can repeat this as many times as you like: existing selections stay in the list. **Add another file** opens the picker again, and the **x** button removes an individual file.
2. Selected files are listed with their sizes and flagged in the list if they are not `.txt` files, empty, larger than 1 MB, duplicated, or over the 20-file limit. The server repeats all validation.
3. Click **Compare documents** (or **Try demo documents**).
4. The results section appears below the form and scrolls into view. It shows:
   - **Top match spotlight** with an overlap heading, the pair names, shared words, a decorative document-and-magnifier illustration, and an animated score ring.
   - **Documents** and **pairs checked** counts.
   - **Highest similarity** with the pair that produced it.
   - **Ranked pairs** from strongest to weakest match, with a percentage, raw score, bar, and shared-word chips.
   - **Similarity matrix** with a shaded cell for each pair; the diagonal is marked `-` because a document is not compared with itself.
5. Click **Compare another set** to return to the empty upload form.

To see the interface without preparing files, click **Try demo documents**. It compares the three files in `demo_docs/`: `solar_energy.txt`, `solar_panels.txt`, and `tomato_garden.txt`. The two solar texts score about 53%, while the tomato-gardening text scores below 3% against both.

### Seasonal backdrop and snow catcher

The backdrop is chosen from the **server's local month** each time the page is rendered. No month name or weather chip is shown in the interface:

| Months | Season | Backdrop |
| --- | --- | --- |
| March-May | Spring | Warm sunlight and softly drifting petals |
| June-August | Summer | Golden sunlight with floating light motes |
| September | Autumn | Falling autumn leaves |
| October-February | Winter | Glowing ice-blue gradients, drifting snowfall, and interactive snow on cards |

During winter, the interface gets two separate snow interactions:

**Snow catcher dock**

- Tap or click a falling snowflake to catch it and add one snowflake to the pile. Keyboard and touch users can activate the snow pile button itself to add snow too.
- The pile holds **12 snowflakes**. As it fills, the pile grows and the heading and hint update; at 12 the dock reads **Pile ready!**
- Tap the full pile to clear it. The snow bursts away, a **Snow cleared!** heading pops in, and the counter resets to `0 / 12`.
- The `-` / `+` button on the dock minimizes or expands the game. That preference is stored in `localStorage`.

**Snow on cards**

- Upload, results, stat, pair, matrix, and how-it-works cards receive their own transparent canvas snow layer. A sculpted SVG cap supplies the soft mounds, icy blue depth, and shadows.
- The cap starts as a thin frost line and grows into a thick, uneven snow bank over roughly 19 seconds.
- On a pointer device, moving through the top of a card erases a soft brush path through the snow and releases tiny snow crumbs. The erased mask slowly refills.
- Clicking the body of a card breaks the current cap into shaded strips that slide, spin, and fall with a particle burst. The card stays in place while snow regrows after a short pause.
- Clicks on buttons, links, inputs, labels, the file dropzone, scrollable tables, and the snow game are ignored so normal controls keep working.

With `prefers-reduced-motion`, snowflakes and card caps are drawn without continuous growth, falling strips, or crumb physics; brushing still clears the cap and it refills after a calm delay. The backdrop and snow interactions are decorative extras; they never affect document scores.

### Web limits and error handling

- Accepted files: `.txt` only, decoded as UTF-8 (a leading BOM is accepted).
- Count: 2 to 20 files per comparison.
- Size: up to 1 MB (1,000,000 bytes) per file.
- Request size: up to 25 MiB (26,214,400 bytes) for the whole upload; anything larger returns a friendly error.
- File names must be unique within one comparison. If two uploads share a name, the comparison is rejected with an error.
- File names are reduced to the basename before display, and all names are HTML-escaped in the results.
- Error responses use HTTP 400 for invalid input and HTTP 413 for an oversized request.
- Cumulative selection uses the browser's `DataTransfer` API. In older browsers that do not support it, each new picker choice replaces the previous selection instead.

The app runs Flask's built-in development server on `127.0.0.1:5000`; it is intended for local use.

## Run from the command line

```bash
python cli.py demo_docs/solar_energy.txt demo_docs/solar_panels.txt demo_docs/tomato_garden.txt
```

Example output:

```text
Compared 3 documents (3 pairs), most similar first:

 53.04%  solar_energy.txt  <->  solar_panels.txt
  2.75%  solar_energy.txt  <->  tomato_garden.txt
  1.01%  solar_panels.txt  <->  tomato_garden.txt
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
    print(f"{pair.score:.3f}  {pair.first} <-> {pair.second}  {pair.shared_terms}")

print(result.documents)      # ['first.txt', 'second.txt', 'third.txt']
print(result.matrix[0][1])   # similarity between the first two documents
```

`compare_documents` accepts a sequence of `Document(name, text)` objects and returns a `Comparison` with:

- `documents`: document names in input order.
- `pairs`: `PairScore(first, second, score, shared_terms)` objects sorted from highest to lowest score. `shared_terms` is a tuple of up to four unigram terms with the strongest shared TF-IDF weight.
- `matrix`: a square, symmetric list of lists of floats; diagonal entries are `1.0`.
- `pair_count` and `top_pair` convenience properties.

Invalid input raises `ComparisonError` (a subclass of `ValueError`).

## How the score is built

1. **Read and validate.** Each document is read as UTF-8 text. Files that are not `.txt`, are empty or whitespace-only, are not valid UTF-8, or exceed 1 MB are rejected. At least 2 and at most 20 documents are required.
2. **Build three TF-IDF profiles.** All documents in one comparison are vectorized together, then each pair is compared with cosine similarity:
   - **55% word profile**: lowercased unigrams, English stop words removed, sublinear term frequency, L2-normalized.
   - **15% phrase profile**: lowercased two-word phrases (bigrams), English stop words removed, sublinear term frequency, L2-normalized.
   - **30% character profile**: overlapping 4- and 5-character n-grams inside non-stop words (each word padded with spaces), sublinear term frequency, L2-normalized. This picks up word-form variants such as `panel` / `panels` or `convert` / `converting` without matching short coincidental fragments.
3. **Handle very short texts.** If a secondary signal cannot be built because the texts have no usable features for it, that weight is dropped and the remaining weights are re-normalized. If the texts contain only stop words, the word model retries without stop-word removal. Scores are clamped to `0.0`-`1.0`.
4. **Rank and display.** Pairs are sorted by descending score (ties are ordered by file name). In the ranked pair list, percentages are the score multiplied by 100 and rounded to one decimal place, with the raw score shown next to each percentage. Matrix cells show the score as a whole-number percentage. The spotlight shows the strongest pair's percentage with one decimal.

- `0.0` means the documents share no weighted signal at all.
- `1.0` means their blended weighted profiles are identical (for example, duplicate texts or texts with the same relative feature frequencies).

Because TF-IDF weights are calculated from the documents in the current comparison, a pair's score can change if you add or remove other documents from the set.

## Project structure

```text
app.py                  Flask app: upload form, validation, result rendering, seasons
similarity.py           Blended TF-IDF comparison engine, validation, data classes
cli.py                  Command-line front end
requirements.txt        Flask and scikit-learn
demo_docs/              Bundled demo texts used by "Try demo documents"
  solar_energy.txt
  solar_panels.txt
  tomato_garden.txt
templates/
  index.html            Page template for the upload form, results, and winter game
static/
  style.css             Blue-and-cream theme, 3D snow caps, aurora, 3D formulas, animations, responsive layout
  app.js                Cumulative file picking, validation, count-up results animation
  weather.js            Seasonal canvas particles and the winter snow catcher game
  snow-cards.js         Card snow accumulation, cursor brushing, click-to-fall strips, and regrowth
  snow-cap.svg          Sculpted snow texture reused by the card canvas renderer
tests/
  test_similarity.py    Core logic, scoring accuracy, and validation tests
  test_app.py           Flask routes, seasons, winter markup, and upload tests
LICENSE                 MIT License
.gitignore
README.md
```

## Run the tests

```bash
python -m unittest discover -s tests -v
```

The suite currently contains **34 tests** covering scoring behavior and accuracy, shared terms, ordering, the similarity matrix, validation limits, CLI-facing byte validation, web routes and error responses, demo mode, oversized requests, HTML escaping, static assets, interactive card-snow markup, all twelve month-to-season mappings, seasonal labels, and winter-only snow game markup.

## Limitations

- **Lexical, not semantic:** The tool combines bag-of-words, bigram phrases, and character n-grams. It cannot reliably detect full paraphrasing, synonym swapping, sentence reordering, translation, or changed structure. Word order is only reflected through two-word phrases.
- **Stop words are mostly ignored:** Common English words are removed for the main word and phrase signals, so overlaps made only of very common words do not score highly.
- **No true stemming or lemmatization:** Character n-grams capture some spelling and word-form similarity (`panel` / `panels`), but there is no linguistic stemmer or semantic model.
- **Scores are not a plagiarism verdict:** A high score means weighted vocabulary and phrasing overlap, not misconduct. A low score does not clear a document of plagiarism. There is no automatic threshold or flagging; every pair is shown and a human must interpret the result.
- **No external source checking:** The tool only compares the documents you give it with each other. It does not search the web, academic databases, or any corpus for sources.
- **Scores depend on the comparison set:** TF-IDF weights are recalculated for the documents included, so scores are relative to that set and are not comparable across different uploads.
- **Plain `.txt` files only:** PDF, Word, HTML, code, and other formats are not supported. There is no OCR and no archive handling. Text must be valid UTF-8.
- **Web limits:** Up to 20 documents per comparison and 1 MB per file (25 MiB per HTTP request). Larger collections are rejected; the CLI has the same document-count and per-file limits but no request-size limit.
- **No persistence or accounts:** There is no database, login, saved history, export, or sharing. Uploaded text is processed in memory and not written to disk by the app; restarting the server loses nothing because nothing is stored. The snow pile is session-only and resets on reload; only the minimized/expanded preference is saved locally.
- **Seasonal backdrop is date-based, not location-based:** It uses the server's local month and timezone, not the visitor's weather or location. Nothing is fetched from a weather service, and the month/weather label is not rendered in the interface.
- **Decorative background layers:** The card snow, aurora ribbons, drifting 3D formulas, and seasonal particles are visual only. They do not affect comparison scores, validation, or uploaded files, and their motion is reduced or removed when `prefers-reduced-motion` is enabled.
- **Local development server only:** The app uses Flask's built-in server, has no authentication, rate limiting, CSRF protection, or production deployment configuration. Do not expose it directly to the public internet as-is.
- **Synchronous processing:** Each request computes all pairs (up to 190 for 20 documents) in one go; it is designed for small collections, not large batches or concurrent users.
- **Demo content:** The files in `demo_docs/` are short illustrative texts. The `87%` badge in the hero illustration is decorative, not a real result.

## License

This project is licensed under the [MIT License](LICENSE).

Copyright (c) 2027 Prerna Pundir
