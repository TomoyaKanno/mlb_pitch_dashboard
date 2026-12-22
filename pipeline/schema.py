"""Durable records: the normalized facts persisted on the data branch."""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Self


# Bump together with DATA_BRANCH in the workflows: each contract version lives
# on its own data branch, so source and data always change over together.
SCHEMA_VERSION = 2

REGULAR_SEASON = "R"
POSTSEASON = frozenset({"F", "D", "L", "W"})


class Record:
    __slots__ = ()

    @classmethod
    def from_dict(cls, value: dict[str, Any]) -> Self:
        """Build from persisted JSON; a missing or unknown field is an error."""
        return cls(**value)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)  # type: ignore[call-overload]


@dataclass(frozen=True, slots=True)
class GameRecord(Record):
    game_pk: int
    game_date: str
    season: int
    game_type: str
    status: str
    game_datetime: str
    away_team_id: int
    away_team_name: str
    away_score: int
    home_team_id: int
    home_team_name: str
    home_score: int


@dataclass(frozen=True, slots=True)
class AppearanceRecord(Record):
    game_pk: int
    game_date: str
    season: int
    team_id: int
    team_name: str
    pitcher_id: int
    pitcher_name: str
    official_started: bool
    appearance_order: int
    pitches: int
    strikes: int
    outs: int
    batters_faced: int
    hits: int
    runs: int
    earned_runs: int
    walks: int
    strikeouts: int
    home_runs: int
    adjusted_role: str = "RP"
    classification_reason: str = "unclassified"
    needs_review: bool = False

    @property
    def key(self) -> tuple[int, int, int]:
        return (self.game_pk, self.team_id, self.pitcher_id)


@dataclass(frozen=True, slots=True)
class FetchStateRecord(Record):
    game_pk: int
    fetch_status: str
    last_attempt_at: str
    last_success_at: str | None
    last_error: str | None
    attempt_count: int


@dataclass(frozen=True, slots=True)
class NextGameRecord(Record):
    team_id: int
    team_name: str
    game_pk: int
    game_date: str
    game_type: str
    game_datetime: str
    opponent_id: int
    opponent_name: str
    is_home: bool
    probable_pitcher_id: int | None
    probable_pitcher_name: str | None
    is_rest_day_today: bool
    schedule_date: str


@dataclass(frozen=True, slots=True)
class RosterPitcherRecord(Record):
    """One player's published pitching depth and 40-man status.

    ``depth_role`` is set for depth-chart arms (``SP``, ``RP`` for bullpen
    ``P``, or ``CP``); 40-man-only rows — position players included — keep a
    null depth role. Status codes come from MLB (``A``, ``D15``, ``RM``, …).
    """

    team_id: int
    team_name: str
    pitcher_id: int
    pitcher_name: str
    depth_role: str | None
    depth_order: int | None
    status_code: str
    status_description: str

    @property
    def key(self) -> tuple[int, int]:
        return (self.team_id, self.pitcher_id)


@dataclass(frozen=True, slots=True)
class SeasonDates(Record):
    """MLB's official boundaries. MLB moves them when games are made up."""

    regular_start: str
    regular_end: str
    postseason_end: str


@dataclass(slots=True)
class Snapshot:
    season: int
    games: dict[int, GameRecord] = field(default_factory=dict)
    appearances: dict[tuple[int, int, int], AppearanceRecord] = field(default_factory=dict)
    fetch_state: dict[int, FetchStateRecord] = field(default_factory=dict)
    next_games: dict[int, NextGameRecord] = field(default_factory=dict)
    roster_pitchers: dict[tuple[int, int], RosterPitcherRecord] = field(default_factory=dict)
