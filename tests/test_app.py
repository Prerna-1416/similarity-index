"""Tests for the Flask web interface."""

from __future__ import annotations

import io
import unittest

from app import MAX_REQUEST_BYTES, app


class WebAppTests(unittest.TestCase):
    def setUp(self):
        app.config.update(TESTING=True)
        self.client = app.test_client()

    @staticmethod
    def upload(files):
        return {
            "mode": "upload",
            "files": [(io.BytesIO(data), name) for name, data in files],
        }

    def test_index_page_loads(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Similarity Index", response.data)
        self.assertIn(b"Choose text files", response.data)

    def test_static_assets_are_served(self):
        for path in ("/static/style.css", "/static/app.js"):
            with self.client.get(path) as response:
                self.assertEqual(response.status_code, 200)

    def test_compare_uploaded_files(self):
        response = self.client.post(
            "/compare",
            data=self.upload(
                [
                    ("first.txt", b"alpha beta gamma delta"),
                    ("second.txt", b"alpha beta gamma delta"),
                    ("third.txt", b"completely different words here"),
                ]
            ),
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Comparison results", response.data)
        self.assertIn(b"first.txt", response.data)
        self.assertIn(b"second.txt", response.data)
        self.assertIn(b"100.0%", response.data)
        self.assertIn(b"Similarity matrix", response.data)

    def test_demo_mode_runs_without_uploads(self):
        response = self.client.post("/compare", data={"mode": "demo"})
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Comparison results", response.data)
        self.assertIn(b"solar_energy.txt", response.data)
        self.assertIn(b"tomato_garden.txt", response.data)

    def test_requires_at_least_two_files(self):
        response = self.client.post(
            "/compare",
            data=self.upload([("only.txt", b"just one document")]),
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn(b"at least 2 documents", response.data)

    def test_missing_files_shows_error(self):
        response = self.client.post("/compare", data={"mode": "upload"})
        self.assertEqual(response.status_code, 400)
        self.assertIn(b"at least two .txt files", response.data)

    def test_rejects_non_txt_upload(self):
        response = self.client.post(
            "/compare",
            data=self.upload([("a.txt", b"hello world"), ("b.pdf", b"hello world")]),
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn(b"not a .txt file", response.data)
        self.assertIn(b"b.pdf", response.data)

    def test_rejects_invalid_utf8_upload(self):
        response = self.client.post(
            "/compare",
            data=self.upload([("a.txt", b"hello world"), ("b.txt", b"\xff\xfe\xfa")]),
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn(b"not valid UTF-8", response.data)

    def test_rejects_duplicate_file_names(self):
        response = self.client.post(
            "/compare",
            data=self.upload([("notes.txt", b"alpha beta"), ("notes.txt", b"alpha beta")]),
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn(b"unique name", response.data)

    def test_rejects_oversized_request(self):
        oversized = b"x" * (MAX_REQUEST_BYTES + 1)
        response = self.client.post(
            "/compare",
            data={"mode": "upload", "files": [(io.BytesIO(oversized), "huge.txt")]},
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 413)
        self.assertIn(b"upload is too large", response.data)

    def test_uploaded_html_names_are_escaped(self):
        response = self.client.post(
            "/compare",
            data=self.upload(
                [
                    ("<img src=x onerror=alert(1)>.txt", b"alpha beta"),
                    ("other.txt", b"alpha beta"),
                ]
            ),
            content_type="multipart/form-data",
        )
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(b"<img src=x onerror=alert(1)>", response.data)
        self.assertIn(b"&lt;img src=x onerror=alert(1)&gt;.txt", response.data)


if __name__ == "__main__":
    unittest.main()
