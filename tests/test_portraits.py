from __future__ import annotations

from urllib.error import URLError

import pytest

from pipeline import portraits


@pytest.mark.parametrize(("photos", "available"), [
    ({1: b"one face", 2: b"another face"}, True),
    ({1: b"stock image", 2: b"stock image"}, False),
])
def test_identical_photos_mean_mlb_is_serving_placeholders(monkeypatch, photos, available) -> None:
    monkeypatch.setattr(portraits, "_fetch", photos.__getitem__)
    assert portraits.portraits_available((1, 2)) is available


def test_an_unreachable_photo_host_does_not_stop_the_build(monkeypatch) -> None:
    def refuse(_: int) -> bytes:
        raise URLError("refused")

    monkeypatch.setattr(portraits, "_fetch", refuse)
    assert portraits.portraits_available((1, 2)) is True
