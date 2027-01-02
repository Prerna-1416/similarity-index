"""Tests for the Flask web interface."""

from __future__ import annotations

import io
import unittest
from datetime import datetime as real_datetime
from unittest.mock import patch

from app import MAX_REQUEST_BYTES, app, weather_for_month


def fixed_now(year: int, month: int, day: int = 15):
    """Patch app.datetime so seasonal rendering can be tested in any month."""

    class FixedDatetime(real_datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(year, month, day, 10, 30)

    return patch("app.datetime", FixedDatetime)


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
        self.assertIn(b"Add another file", response.data)
        self.assertIn(b"weather-canvas", response.data)
        self.assertIn(b"weather.js", response.data)
        self.assertIn(b"snow-cards.js", response.data)
        self.assertIn(b"data-snow-texture", response.data)
        self.assertIn(b"snow-cap.svg", response.data)
        self.assertIn(b'class="formula-scene"', response.data)
        self.assertIn(b"tf-idf(t, d)", response.data)
        self.assertIn(b'class="aurora"', response.data)
        self.assertIn(b"aurora-ribbon", response.data)
        self.assertNotIn(b"weather-meta", response.data)
        self.assertNotIn(b"weather-chip", response.data)

    def test_static_assets_are_served(self):
        for path in (
            "/static/style.css",
            "/static/app.js",
            "/static/weather.js",
            "/static/snow-cards.js",
            "/static/snow-cap.svg",
        ):
            with self.client.get(path) as response:
                self.assertEqual(response.status_code, 200)

    def test_interactive_card_snow_markup_is_present(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        page = response.data.decode("utf-8")
        self.assertIn('data-season="', page)
        self.assertIn("snow-cards.js", page)
        self.assertIn("data-snow-texture=", page)
        self.assertIn("/static/snow-cap.svg", page)
        # The script must run after the DOM and weather script are available.
        self.assertLess(page.index("weather.js"), page.index("snow-cards.js"))
        self.assertLess(page.index("snow-cards.js"), page.index("app.js"))

    def test_seasons_and_winter_game_follow_the_month(self):
        expected = {
            1: ("winter", "light snowfall"),
            2: ("winter", "light snowfall"),
            3: ("spring", "sunlight & drifting petals"),
            4: ("spring", "sunlight & drifting petals"),
            5: ("spring", "sunlight & drifting petals"),
            6: ("summer", "golden sunlight"),
            7: ("summer", "golden sunlight"),
            8: ("summer", "golden sunlight"),
            9: ("autumn", "falling leaves"),
            10: ("winter", "light snowfall"),
            11: ("winter", "light snowfall"),
            12: ("winter", "light snowfall"),
        }
        for month, (season, label) in expected.items():
            with self.subTest(month=month):
                self.assertEqual(weather_for_month(month), (season, label))
                with fixed_now(2027, month):
                    response = self.client.get("/")
                self.assertEqual(response.status_code, 200)
                self.assertIn(f'class="season-{season}"'.encode(), response.data)
                month_name = real_datetime(2027, month, 15).strftime("%B")
                self.assertNotIn(month_name.encode(), response.data)
                self.assertNotIn(label.replace("&", "&amp;").encode(), response.data)
                self.assertNotIn(b"weather-chip", response.data)
                if season == "winter":
                    self.assertIn(b'id="weather-game"', response.data)
                    self.assertIn(b"Snow catcher", response.data)
                    self.assertIn(b"Snow cleared!", response.data)
                else:
                    self.assertNotIn(b'id="weather-game"', response.data)

    def test_march_to_september_uses_sunlight_or_leaves(self):
        self.assertEqual(weather_for_month(3)[0], "spring")
        self.assertEqual(weather_for_month(9), ("autumn", "falling leaves"))
        self.assertEqual(weather_for_month(10), ("winter", "light snowfall"))
        self.assertEqual(weather_for_month(2), ("winter", "light snowfall"))

    def test_winter_page_does_not_render_game_for_other_seasons(self):
        with fixed_now(2027, 7):
            summer = self.client.get("/")
        self.assertEqual(summer.status_code, 200)
        self.assertIn(b'class="season-summer"', summer.data)
        self.assertNotIn(b"golden sunlight", summer.data)
        self.assertNotIn(b"July", summer.data)
        self.assertNotIn(b"weather-score", summer.data)
        self.assertNotIn(b'id="snow-pile"', summer.data)
        self.assertNotIn(b'id="game-pop"', summer.data)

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
