"""Shared indexes over one validated season, so views never rescan it."""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable, Iterable
from dataclasses import fields
from datetime import date, timedelta
from functools import cached_property

from ..contract import Line
from ..schema import REGULAR_SEASON, AppearanceRecord, GameRecord, NextGameRecord, RosterPitcherRecord, Snapshot

LINE_FIELDS = tuple(item.name for item in fields(Line))


def line(row: AppearanceRecord) -> dict[str, int]:
    """One outing's results, as the fields of a contract ``Line``."""
    return {name: getattr(row, name) for name in LINE_FIELDS}


def _grouped[K, V](rows: Iterable[V], key: Callable[[V], K]) -> dict[K, list[V]]:
    result: dict[K, list[V]] = defaultdict(list)
    for row in rows:
        result[key(row)].append(row)
    return dict(result)


def days_between(start: str, end: str) -> int:
    return (date.fromisoformat(end) - date.fromisoformat(start)).days


class SeasonFacts:
    def __init__(self, snapshot: Snapshot) -> None:
        self.season = snapshot.season
        self.games = snapshot.games
        self.next_games = snapshot.next_games
        order = lambda row: (  # noqa: E731
            row.game_date, snapshot.games[row.game_pk].game_datetime, row.game_pk, row.appearance_order,
        )
        self.appearances = sorted(snapshot.appearances.values(), key=order)
        self.regular = [row for row in self.appearances if self.is_regular(row)]
        self.by_game_team = _grouped(self.appearances, lambda row: (row.game_pk, row.team_id))
        self.by_team = _grouped(self.appearances, lambda row: row.team_id)
        self.by_pitcher = _grouped(self.appearances, lambda row: row.pitcher_id)
        self.roster_by_team: dict[int, dict[int, RosterPitcherRecord]] = {
            team_id: {row.pitcher_id: row for row in rows}
            for team_id, rows in _grouped(snapshot.roster_pitchers.values(), lambda row: row.team_id).items()
        }
        self.roster_by_pitcher = {row.pitcher_id: row for row in snapshot.roster_pitchers.values()}

    def is_regular(self, row: AppearanceRecord) -> bool:
        return self.games[row.game_pk].game_type == REGULAR_SEASON

    @cached_property
    def club_names(self) -> dict[int, str]:
        """Latest published name of every club that has played."""
        return {row.team_id: row.team_name for row in self.appearances}

    def last_game(self, team_id: int) -> GameRecord:
        """Latest available completed game, by MLB's scheduled start."""
        return self.games[self.by_team[team_id][-1].game_pk]

    def next_game(self, team_id: int) -> NextGameRecord | None:
        return self.next_games.get(team_id)

    def as_of_date(self, team_id: int) -> str:
        """Day the recent-workload views look ahead from.

        The Eastern schedule date captured by refresh, or the latest available
        completed game when nothing is upcoming.
        """
        last, upcoming = self.last_game(team_id), self.next_game(team_id)
        return max(last.game_date, upcoming.schedule_date) if upcoming else last.game_date

    def window(self, team_id: int, days: int) -> list[str]:
        """Calendar dates ending the day before the as-of date.

        An off day therefore counts as rest. The window never ends before the
        latest available completed game.
        """
        eve = date.fromisoformat(self.as_of_date(team_id)) - timedelta(days=1)
        end = max(eve, date.fromisoformat(self.last_game(team_id).game_date))
        return [(end - timedelta(days=offset)).isoformat() for offset in reversed(range(days))]

    def opponent_id(self, row: AppearanceRecord) -> int:
        game = self.games[row.game_pk]
        return game.home_team_id if game.away_team_id == row.team_id else game.away_team_id

    @cached_property
    def pitchers(self) -> dict[int, tuple[str, int]]:
        """Name and current club of everyone a page can link to.

        Depth-chart arms and announced starters are linked before they first
        pitch in a season, so they belong here as much as those who have.
        """
        people = {
            game.probable_pitcher_id: (game.probable_pitcher_name or "", game.team_id)
            for game in self.next_games.values() if game.probable_pitcher_id is not None
        }
        people |= {row.pitcher_id: (row.pitcher_name, row.team_id) for row in self.appearances}
        return people | {
            row.pitcher_id: (row.pitcher_name, row.team_id)
            for row in self.roster_by_pitcher.values() if row.depth_role or row.pitcher_id in people
        }

    def current_team_id(self, pitcher_id: int) -> int:
        return self.pitchers[pitcher_id][1]

    def pitcher_name(self, pitcher_id: int) -> str:
        return self.pitchers[pitcher_id][0]
