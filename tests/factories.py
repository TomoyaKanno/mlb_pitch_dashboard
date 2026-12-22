"""Compact builders for durable records; tests state only what they assert."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from pipeline.schema import (
    AppearanceRecord,
    FetchStateRecord,
    GameRecord,
    NextGameRecord,
    RosterPitcherRecord,
    Snapshot,
)

NOW = datetime(2026, 7, 20, 12, tzinfo=timezone.utc)
AWAY, HOME = 100, 200


def game(game_pk: int, game_date: str, **changes: Any) -> GameRecord:
    values = {
        "game_pk": game_pk, "game_date": game_date, "season": 2026, "game_type": "R", "status": "Final",
        "game_datetime": f"{game_date}T23:10:00Z",
        "away_team_id": AWAY, "away_team_name": "Away", "away_score": 2,
        "home_team_id": HOME, "home_team_name": "Home", "home_score": 5,
    }
    return GameRecord(**(values | changes))


def appearance(
    of: GameRecord, team_id: int, pitcher_id: int, pitches: int, *, started: bool = False, order: int = 1,
    **changes: Any,
) -> AppearanceRecord:
    values = {
        "game_pk": of.game_pk, "game_date": of.game_date, "season": of.season, "team_id": team_id,
        "team_name": of.away_team_name if team_id == of.away_team_id else of.home_team_name,
        "pitcher_id": pitcher_id, "pitcher_name": f"Pitcher {pitcher_id}",
        "official_started": started, "appearance_order": 0 if started else order,
        "pitches": pitches, "strikes": pitches // 2, "outs": 3, "batters_faced": 4, "hits": 1, "runs": 1,
        "earned_runs": 1, "walks": 1, "strikeouts": 1, "home_runs": 0,
        "adjusted_role": "SP" if started else "RP",
        "classification_reason": "official starter" if started else "official reliever",
    }
    return AppearanceRecord(**(values | changes))


def boxscore(of: GameRecord) -> list[AppearanceRecord]:
    """Two starters and one away reliever, with ids derived from the game."""
    return [
        appearance(of, AWAY, of.game_pk * 10 + 1, 82, started=True),
        appearance(of, AWAY, of.game_pk * 10 + 2, 24),
        appearance(of, HOME, of.game_pk * 10 + 3, 91, started=True),
    ]


def next_game(team_id: int, game_date: str, *, schedule_date: str, **changes: Any) -> NextGameRecord:
    opponent = HOME if team_id == AWAY else AWAY
    values = {
        "team_id": team_id, "team_name": f"Club {team_id}", "game_pk": 999, "game_date": game_date,
        "game_type": "R", "game_datetime": f"{game_date}T23:10:00Z", "opponent_id": opponent,
        "opponent_name": f"Club {opponent}", "is_home": team_id == HOME, "probable_pitcher_id": None,
        "probable_pitcher_name": None, "is_rest_day_today": game_date > schedule_date,
        "schedule_date": schedule_date,
    }
    return NextGameRecord(**(values | changes))


def roster(
    team_id: int, pitcher_id: int, role: str | None, order: int | None = 0, *, status: str = "A", **changes: Any,
) -> RosterPitcherRecord:
    values = {
        "team_id": team_id, "team_name": f"Club {team_id}", "pitcher_id": pitcher_id,
        "pitcher_name": f"Pitcher {pitcher_id}", "depth_role": role,
        "depth_order": order if role else None, "status_code": status, "status_description": f"Status {status}",
    }
    return RosterPitcherRecord(**(values | changes))


def snapshot(
    games: list[GameRecord],
    appearances: list[AppearanceRecord],
    *,
    next_games: list[NextGameRecord] = (),
    rosters: list[RosterPitcherRecord] = (),
    season: int = 2026,
) -> Snapshot:
    return Snapshot(
        season=season,
        games={row.game_pk: row for row in games},
        appearances={row.key: row for row in appearances},
        fetch_state={
            row.game_pk: FetchStateRecord(row.game_pk, "success", NOW.isoformat(), NOW.isoformat(), None, 1)
            for row in games
        },
        next_games={row.team_id: row for row in next_games},
        roster_pitchers={row.key: row for row in rosters},
    )
