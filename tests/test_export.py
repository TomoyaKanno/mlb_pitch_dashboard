from __future__ import annotations

import json
from datetime import date
from pathlib import Path

import pytest

from pipeline.clubs import CLUBS as IDENTITIES
from pipeline.contract import typescript
from pipeline.export import NotPublishable, build_files, export_site
from pipeline.replay import rewind
from pipeline.storage import write_snapshot
from tests.factories import NOW, appearance, game, next_game, roster, snapshot

ROOT = Path(__file__).resolve().parents[1]
CLUBS = list(IDENTITIES)


def league_day(day: str, first_pk: int, season: int = 2026) -> tuple[list, list]:
    """One game for every club, with a starter and a reliever on each side."""
    games, rows = [], []
    for index, (away, home) in enumerate(zip(CLUBS[::2], CLUBS[1::2], strict=True)):
        played = game(
            first_pk + index, day, season=season,
            away_team_id=away, away_team_name=f"Club {away}", home_team_id=home, home_team_name=f"Club {home}",
        )
        games.append(played)
        for team in (away, home):
            rows += [appearance(played, team, team * 10, 80, started=True), appearance(played, team, team * 10 + 1, 20)]
    return games, rows


def league(season: int, days: list[str]):
    games, rows = [], []
    for number, day in enumerate(days):
        more_games, more_rows = league_day(day, season * 1000 + number * 100, season)
        games += more_games
        rows += more_rows
    return snapshot(games, rows, season=season, rosters=[roster(119, 1191, "RP")] if season == 2026 else [])


def metadata(result: str = "complete") -> dict:
    return {
        "result": result, "generated_at": NOW.isoformat(), "role_reviewed_through": None,
        "scheduled_games": 30, "current_games": 30, "stale_games": 0, "missing_games": 0,
        "season_dates": {
            "regular_start": "2026-03-25", "regular_end": "2026-09-27", "postseason_end": "2026-10-28",
        },
    }


def build(current, manifest=None):
    return dict(
        build_files(
            current, [], manifest or metadata(), favorite_team_ids=[119], overrides={}, data_commit="abc",
        )
    )


def test_committed_typescript_matches_the_contract() -> None:
    assert (ROOT / "web/src/contract.ts").read_text() == typescript(), (
        "run: python -m pipeline.contract > web/src/contract.ts"
    )


def test_linked_pitchers_have_a_page_before_their_first_outing() -> None:
    current = league(2026, ["2026-07-18"])
    current.roster_pitchers |= {row.key: row for row in [roster(119, 5001, "RP"), roster(119, 5002, None)]}
    current.next_games[119] = next_game(
        119, "2026-07-20", schedule_date="2026-07-20", probable_pitcher_id=5003, probable_pitcher_name="Debut Starter",
    )

    files = build(current)

    assert files["pitchers/5001.json"].outings == []
    assert (files["pitchers/5003.json"].name, files["pitchers/5003.json"].team_id) == ("Debut Starter", 119)
    assert "pitchers/5002.json" not in files  # a 40-man player no page lists


def test_export_writes_every_page_for_every_club_and_pitcher(tmp_path, monkeypatch) -> None:
    asked: list[tuple[int, int]] = []
    monkeypatch.setattr("pipeline.export.portraits_available", lambda pair: bool(asked.append(pair)))
    for season in (2023, 2024, 2025, 2026):
        write_snapshot(league(season, [f"{season}-07-18", f"{season}-07-19"]), metadata(), tmp_path / "in")
    out = tmp_path / "out"
    (out / "stale").mkdir(parents=True)

    count = export_site(
        tmp_path / "in", out, {"season": 2026, "favorite_team_ids": [119]}, tmp_path / "none.json",
    )

    files = {path.relative_to(out).as_posix() for path in out.rglob("*.json")}
    assert count == len(files) == 6 + 30 + 60
    assert not (out / "stale").exists()
    assert {"meta.json", "bullpens.json", "season.json", "trends.json", "pitchers.json", "reviews.json"} < files
    meta = json.loads((out / "meta.json").read_text())
    assert (meta["portraits"], meta["replay_date"]) == (False, None)
    assert len(asked) == 1 and len(set(asked[0])) == 2
    team = json.loads((out / "teams/lad.json").read_text())
    assert team["team_id"] == 119
    assert [arm["name"] for arm in team["bullpen"]["arms"]] == ["Pitcher 1191"]
    history = json.loads((out / "pitchers/1190.json").read_text())["seasons"]
    assert [(row["season"], row["total"]) for row in history] == [(year, 160) for year in range(2023, 2027)]


def test_export_refuses_a_failed_refresh_or_an_incomplete_league() -> None:
    current = league(2026, ["2026-07-18"])
    with pytest.raises(NotPublishable, match="refresh failed"):
        build(current, metadata("failed"))

    games, rows = league_day("2026-07-18", 1)
    with pytest.raises(NotPublishable, match="all 30 clubs need a completed game; 28 have one"):
        build(snapshot(games[1:], [row for row in rows if row.game_pk != 1]))


def test_replay_shows_the_season_as_it_stood_that_morning() -> None:
    finished = league(2026, ["2026-07-18", "2026-07-20"])
    morning = rewind(finished, date(2026, 7, 19))

    assert {row.game_date for row in morning.games.values()} == {"2026-07-18"}
    assert len(morning.appearances) == 60
    upcoming = morning.next_games[119]
    assert (upcoming.game_date, upcoming.is_rest_day_today) == ("2026-07-20", True)
    assert upcoming.probable_pitcher_id == 1190
    assert build(morning)["teams/lad.json"].as_of_date == "2026-07-19"


def test_the_offseason_site_keeps_one_september_morning(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr("pipeline.export.portraits_available", lambda pair: True)
    finished = metadata() | {"generated_at": "2026-12-01T09:17:00+00:00"}
    for season in (2023, 2024, 2025, 2026):
        write_snapshot(league(season, [f"{season}-09-19", f"{season}-09-20"]), finished, tmp_path / "in")
    out = tmp_path / "out"

    export_site(tmp_path / "in", out, {"season": 2026, "favorite_team_ids": [119]}, tmp_path / "none.json")

    def read(path: str) -> dict:
        return json.loads((out / path).read_text())

    assert read("meta.json")["replay_date"] == read("replay/meta.json")["replay_date"] == "2026-09-20"
    assert read("replay/meta.json")["generated_at"].startswith("2026-09-20")
    assert read("teams/lad.json")["next_game"] is None
    assert read("replay/teams/lad.json")["last_game"]["date"] == "2026-09-19"
    assert read("replay/teams/lad.json")["next_game"]["date"] == "2026-09-20"
