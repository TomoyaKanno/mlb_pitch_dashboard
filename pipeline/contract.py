"""The browser contract: every JSON file the site loads, as typed read models.

These dataclasses are the only definition. ``python -m pipeline.contract``
prints the matching TypeScript, which is committed as ``web/src/contract.ts``;
a test keeps the two identical.
"""
from __future__ import annotations

import types
from dataclasses import dataclass, fields, is_dataclass
from typing import Literal, Union, get_args, get_origin, get_type_hints

Role = Literal["SP", "RP"]
GameType = Literal["R", "F", "D", "L", "W"]
ArmGroup = Literal["active", "other", "unavailable"]


@dataclass(frozen=True, slots=True, kw_only=True)
class Line:
    """Countable pitching results for one outing or any sum of outings."""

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


# --- meta.json ---------------------------------------------------------------


@dataclass(frozen=True, slots=True, kw_only=True)
class Club:
    team_id: int
    name: str
    nickname: str
    abbreviation: str
    division: str


@dataclass(frozen=True, slots=True, kw_only=True)
class SnapshotStatus:
    result: Literal["complete", "partial"]
    scheduled_games: int
    current_games: int
    stale_games: int
    missing_games: int


@dataclass(frozen=True, slots=True, kw_only=True)
class Meta:
    schema_version: int
    season: int
    generated_at: str
    data_commit: str | None
    status: SnapshotStatus
    regular_season_end: str
    postseason_end: str
    replay_date: str | None  # the morning kept in replay/ while the season is over
    favorite_team_ids: list[int]
    portraits: bool
    clubs: list[Club]


# --- teams/<abbreviation>.json -----------------------------------------------


@dataclass(frozen=True, slots=True, kw_only=True)
class GameSide:
    team_id: int
    score: int


@dataclass(frozen=True, slots=True, kw_only=True)
class GamePitcher(Line):
    """``era`` is the pitcher's regular-season mark for all teams, to date."""

    pitcher_id: int
    name: str
    started: bool
    era: float | None


@dataclass(frozen=True, slots=True, kw_only=True)
class LastGame:
    game_pk: int
    date: str
    game_type: GameType
    away: GameSide
    home: GameSide
    pitchers: list[GamePitcher]


@dataclass(frozen=True, slots=True, kw_only=True)
class Start(Line):
    game_pk: int
    date: str
    opponent_id: int


@dataclass(frozen=True, slots=True, kw_only=True)
class Starter:
    """``days_rest`` counts full off-days since the last official start."""

    pitcher_id: int
    name: str
    days_rest: int | None
    recent_starts: list[Start]
    relief_since_start: str | None
    relief_pitches_since_start: int


@dataclass(frozen=True, slots=True, kw_only=True)
class Glance:
    """Active depth-chart relievers, by name, grouped by recent use."""

    last_day: list[str]
    back_to_back: list[str]
    idle: list[str]


@dataclass(frozen=True, slots=True, kw_only=True)
class NextGame:
    game_pk: int
    date: str
    datetime: str
    game_type: GameType
    opponent_id: int
    opponent_name: str
    is_home: bool
    is_rest_day: bool
    schedule_date: str
    probable: Starter | None
    opponent_probable: Starter | None


@dataclass(frozen=True, slots=True, kw_only=True)
class BullpenArm:
    """``pitches`` aligns with the board's dates; ``start_days`` indexes starts."""

    pitcher_id: int
    name: str
    group: ArmGroup
    closer: bool
    pitches: list[int]
    start_days: list[int]
    badge: str | None
    badge_description: str | None


@dataclass(frozen=True, slots=True, kw_only=True)
class BullpenBoard:
    """``games`` counts the team's games on each date, so off days show."""

    dates: list[str]
    games: list[int]
    glance: Glance
    arms: list[BullpenArm]


@dataclass(frozen=True, slots=True, kw_only=True)
class LeagueRank:
    """A bullpen's last three days among teams with a game ahead, who share a calendar."""

    pitches: int
    teams: int
    more: int  # teams whose bullpens threw more
    fewer: int


@dataclass(frozen=True, slots=True, kw_only=True)
class RotationArm(Starter):
    """All recent work, for any team, on the bullpen board's dates."""

    pitches: list[int]
    start_days: list[int]


@dataclass(frozen=True, slots=True, kw_only=True)
class PitcherTotals(Line):
    pitcher_id: int
    name: str
    games: int
    starts: int
    adjusted_sp: int
    adjusted_rp: int


@dataclass(frozen=True, slots=True, kw_only=True)
class TeamReport:
    team_id: int
    as_of_date: str
    wins: int
    losses: int
    last_game: LastGame
    next_game: NextGame | None
    bullpen: BullpenBoard
    bullpen_rank: LeagueRank | None
    opponent_bullpen_rank: LeagueRank | None
    rotation: list[RotationArm]
    staff: list[PitcherTotals]


# --- bullpens.json -----------------------------------------------------------


@dataclass(frozen=True, slots=True, kw_only=True)
class UpcomingGame:
    game_pk: int
    date: str
    datetime: str
    opponent_id: int
    is_home: bool


@dataclass(frozen=True, slots=True, kw_only=True)
class BullpenLoad:
    """One bullpen's relief pitches per day, aligned to its own ``dates``."""

    team_id: int
    as_of_date: str
    dates: list[str]
    games: list[int]
    pitches: list[int]
    glance: Glance
    next_game: UpcomingGame | None


@dataclass(frozen=True, slots=True, kw_only=True)
class BullpensReport:
    teams: list[BullpenLoad]


# --- season.json and trends.json ---------------------------------------------


@dataclass(frozen=True, slots=True, kw_only=True)
class TeamSeason:
    team_id: int
    games: int
    wins: int
    losses: int
    total: int
    official_sp: int
    official_rp: int
    adjusted_sp: int
    adjusted_rp: int
    bulk_to_sp: int
    opener_to_rp: int


@dataclass(frozen=True, slots=True, kw_only=True)
class CompleteGame:
    date: str
    game_pk: int
    team_id: int
    pitcher_id: int
    name: str
    pitches: int


@dataclass(frozen=True, slots=True, kw_only=True)
class SeasonReport:
    teams: list[TeamSeason]
    complete_games: list[CompleteGame]


@dataclass(frozen=True, slots=True, kw_only=True)
class TeamTrend:
    """Daily increments aligned with ``TrendsReport.dates``; zero when idle."""

    team_id: int
    games: list[int]
    total: list[int]
    official_sp: list[int]
    adjusted_sp: list[int]


@dataclass(frozen=True, slots=True, kw_only=True)
class TrendsReport:
    dates: list[str]
    teams: list[TeamTrend]


# --- pitchers.json and pitchers/<id>.json ------------------------------------


@dataclass(frozen=True, slots=True, kw_only=True)
class PitcherRow(PitcherTotals):
    """Regular-season totals; postseason pitches are kept apart."""

    team_id: int
    postseason_pitches: int
    last_date: str


@dataclass(frozen=True, slots=True, kw_only=True)
class PitchersReport:
    pitchers: list[PitcherRow]


@dataclass(frozen=True, slots=True, kw_only=True)
class PitcherSeason:
    """Sparse regular-season outings: ``pitches[i]`` were thrown on ``days[i]``."""

    season: int
    season_days: int
    total: int
    days: list[int]
    pitches: list[int]


@dataclass(frozen=True, slots=True, kw_only=True)
class Outing(Line):
    game_pk: int
    date: str
    game_type: GameType
    team_id: int
    opponent_id: int
    is_home: bool
    started: bool
    adjusted_role: Role


@dataclass(frozen=True, slots=True, kw_only=True)
class PitcherReport:
    pitcher_id: int
    name: str
    team_id: int
    seasons: list[PitcherSeason]
    outings: list[Outing]


# --- reviews.json ------------------------------------------------------------


@dataclass(frozen=True, slots=True, kw_only=True)
class StaffUse:
    pitcher_id: int
    name: str
    pitches: int


@dataclass(frozen=True, slots=True, kw_only=True)
class RoleDecision:
    """One appearance with everyone who pitched for the team that day, in order."""

    date: str
    game_pk: int
    team_id: int
    pitcher_id: int
    official_role: Role
    adjusted_role: Role
    reason: str
    staff: list[StaffUse]


@dataclass(frozen=True, slots=True, kw_only=True)
class ReviewsReport:
    reviewed_through: str | None
    automatic_openers: int
    automatic_bulk: int
    decisions: list[RoleDecision]
    pending: list[RoleDecision]


ALIASES = {"Role": Role, "GameType": GameType, "ArmGroup": ArmGroup}
_PRIMITIVES = {int: "number", float: "number", str: "string", bool: "boolean", type(None): "null"}


def _typescript(hint: object) -> str:
    for name, alias in ALIASES.items():
        if hint == alias:
            return name
    if hint in _PRIMITIVES:
        return _PRIMITIVES[hint]  # type: ignore[index]
    if is_dataclass(hint):
        return hint.__name__  # type: ignore[union-attr]
    origin, args = get_origin(hint), get_args(hint)
    if origin is Literal:
        return " | ".join(f'"{value}"' for value in args)
    if origin in (Union, types.UnionType):
        return " | ".join(_typescript(arg) for arg in args)
    if origin is list:
        return f"{_typescript(args[0])}[]"
    raise TypeError(f"no TypeScript mapping for {hint!r}")


def typescript() -> str:
    lines = [
        "// Generated by `python -m pipeline.contract`. Edit pipeline/contract.py instead.",
        "",
        *(f"export type {name} = {' | '.join(repr(v).replace(chr(39), chr(34)) for v in get_args(alias))};"
          for name, alias in ALIASES.items()),
    ]
    models = [value for value in globals().values() if isinstance(value, type) and is_dataclass(value)]
    for model in models:
        base = model.__base__
        inherited = {item.name for item in fields(base)} if is_dataclass(base) else set()
        extends = f" extends {base.__name__}" if inherited else ""
        hints = get_type_hints(model)
        lines += ["", f"export interface {model.__name__}{extends} {{"]
        lines += [
            f"  {item.name}: {_typescript(hints[item.name])};"
            for item in fields(model) if item.name not in inherited
        ]
        lines.append("}")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    print(typescript(), end="")
