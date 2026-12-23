"""Rewind a finished snapshot to any morning of its season.

The site keeps one late-season morning to look back at while no games are
played, and in-season screens can be built and tested all year. Rosters stay as
persisted, because MLB serves no historical depth charts.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from .schema import NextGameRecord, Snapshot

LOOKAHEAD_DAYS = 14


def offseason_replay(manifest: dict[str, Any]) -> date | None:
    """The morning a week before the regular season ended, once every game is over.

    Close enough to the end that the persisted rosters still fit it.
    """
    dates = manifest["season_dates"]
    if manifest["generated_at"][:10] <= dates["postseason_end"]:
        return None
    return date.fromisoformat(dates["regular_end"]) - timedelta(days=7)


def rewind_manifest(manifest: dict[str, Any], as_of: date) -> dict[str, Any]:
    return manifest | {"result": "complete", "generated_at": f"{as_of.isoformat()}T09:17:00+00:00"}


def rewind(snapshot: Snapshot, as_of: date) -> Snapshot:
    today, horizon = as_of.isoformat(), (as_of + timedelta(days=LOOKAHEAD_DAYS)).isoformat()
    games = {key: game for key, game in snapshot.games.items() if game.game_date < today}
    upcoming = sorted(
        (game for game in snapshot.games.values() if today <= game.game_date <= horizon),
        key=lambda game: (game.game_date, game.game_datetime, game.game_pk),
    )
    starters = {
        (row.game_pk, row.team_id): row for row in snapshot.appearances.values() if row.official_started
    }
    next_games: dict[int, NextGameRecord] = {}
    for game in upcoming:
        away, home = (game.away_team_id, game.away_team_name), (game.home_team_id, game.home_team_name)
        for (team_id, name), (opponent_id, opponent), is_home in ((away, home, False), (home, away, True)):
            if team_id in next_games:
                continue
            starter = starters.get((game.game_pk, team_id))
            next_games[team_id] = NextGameRecord(
                team_id=team_id,
                team_name=name,
                game_pk=game.game_pk,
                game_date=game.game_date,
                game_type=game.game_type,
                game_datetime=game.game_datetime,
                opponent_id=opponent_id,
                opponent_name=opponent,
                is_home=is_home,
                probable_pitcher_id=starter.pitcher_id if starter else None,
                probable_pitcher_name=starter.pitcher_name if starter else None,
                is_rest_day_today=game.game_date != today,
                schedule_date=today,
            )
    return Snapshot(
        season=snapshot.season,
        games=games,
        appearances={key: row for key, row in snapshot.appearances.items() if row.game_pk in games},
        fetch_state={key: row for key, row in snapshot.fetch_state.items() if key in games},
        next_games=next_games,
        roster_pitchers=snapshot.roster_pitchers,
    )
