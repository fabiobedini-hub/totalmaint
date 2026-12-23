"""The version shown in Settings must match the server's."""
import re
from pathlib import Path

from app.config import APP_VERSION


def test_frontend_version_matches_server():
    js = (Path(__file__).resolve().parents[2] / "frontend" / "app.js").read_text(encoding="utf-8")
    assert re.search(r'^const APP_VERSION = "([^"]+)";', js, re.M).group(1) == APP_VERSION
