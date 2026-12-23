"""Whether MLB's photo CDN is serving real headshots.

During a lockout MLB replaces every player's photo with one stock image. The
site leaves portraits out until two different pitchers get different pictures.
"""
from __future__ import annotations

import urllib.error
import urllib.request

# The same picture the site would show, including MLB's stand-in for a missing one.
HEADSHOT = (
    "https://img.mlbstatic.com/mlb-photos/image/upload/w_60,d_people:generic:headshot:67:current.png,q_auto:best"
    "/v1/people/{}/headshot/67/current"
)
TIMEOUT_SECONDS = 10


def _fetch(pitcher_id: int) -> bytes:
    request = urllib.request.Request(HEADSHOT.format(pitcher_id), headers={"User-Agent": "mlb-pitch-workload"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return response.read()


def portraits_available(pitcher_ids: tuple[int, int]) -> bool:
    """Compare two pitchers' photos; assume they are fine if MLB cannot be reached."""
    try:
        first, second = map(_fetch, pitcher_ids)
    except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
        print(f"Portrait check skipped: {error}")
        return True
    return first != second
