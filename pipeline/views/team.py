from __future__ import annotations

from dataclasses import fields

from ..contract import (
    BullpenBoard, GamePitcher, GameSide, LastGame, LeagueRank, NextGame, PitcherTotals, RotationArm, Start, Starter,
    TeamReport,
)
from ..schema import AppearanceRecord, NextGameRecord
from .facts import LINE_FIELDS, SeasonFacts, days_between, sum_line

RECENT_STARTS = 5


def _line(row: AppearanceRecord) -> dict[str, int]:
    return {name: getattr(row, name) for name in LINE_FIELDS}


def starter(facts: SeasonFacts, pitcher_id: int, name: str, as_of_date: str) -> Starter:
    """Recent official starts, newest first, and full off-days since the last.

    Starts follow the pitcher across teams. Relief thrown since the last start
    is reported beside the rest it interrupts rather than changing it.
    """
    rows = [row for row in facts.by_pitcher.get(pitcher_id, []) if row.game_date <= as_of_date]
    starts = [row for row in rows if row.official_started]
    since = [row for row in rows if not starts or row.game_date > starts[-1].game_date]
    relief = [row for row in since if not row.official_started] if starts else []
    return Starter(
        pitcher_id=pitcher_id,
        name=name,
        days_rest=max(0, days_between(starts[-1].game_date, as_of_date) - 1) if starts else None,
        recent_starts=[
            Start(
                game_pk=row.game_pk, date=row.game_date, opponent_id=facts.opponent_id(row), **_line(row),
            )
            for row in reversed(starts[-RECENT_STARTS:])
        ],
        relief_since_start=relief[-1].game_date if relief else None,
        relief_pitches_since_start=sum(row.pitches for row in relief),
    )


def _rotation_arm(facts: SeasonFacts, pitcher_id: int, name: str, as_of_date: str, dates: list[str]) -> RotationArm:
    pitches = dict.fromkeys(dates, 0)
    starts = set()
    for row in facts.by_pitcher.get(pitcher_id, []):
        if row.game_date in pitches:
            pitches[row.game_date] += row.pitches
            if row.official_started:
                starts.add(row.game_date)
    summary = starter(facts, pitcher_id, name, as_of_date)
    return RotationArm(
        **{item.name: getattr(summary, item.name) for item in fields(Starter)},
        pitches=list(pitches.values()),
        start_days=[index for index, day in enumerate(dates) if day in starts],
    )


def _era(facts: SeasonFacts, pitcher_id: int) -> float | None:
    rows = [row for row in facts.by_pitcher[pitcher_id] if facts.is_regular(row)]
    outs = sum(row.outs for row in rows)
    return round(27 * sum(row.earned_runs for row in rows) / outs, 2) if outs else None


def _probable(facts: SeasonFacts, game: NextGameRecord | None) -> Starter | None:
    if game is None or game.probable_pitcher_id is None or game.probable_pitcher_name is None:
        return None
    return starter(facts, game.probable_pitcher_id, game.probable_pitcher_name, game.game_date)


def _next_game(facts: SeasonFacts, team_id: int) -> NextGame | None:
    game = facts.next_game(team_id)
    if game is None:
        return None
    opposing = facts.next_game(game.opponent_id)
    return NextGame(
        game_pk=game.game_pk,
        date=game.game_date,
        datetime=game.game_datetime,
        game_type=game.game_type,  # type: ignore[arg-type]
        opponent_id=game.opponent_id,
        opponent_name=game.opponent_name,
        is_home=game.is_home,
        is_rest_day=game.is_rest_day_today,
        schedule_date=game.schedule_date,
        probable=_probable(facts, game),
        opponent_probable=(
            _probable(facts, opposing) if opposing and opposing.game_pk == game.game_pk else None
        ),
    )


def _last_game(facts: SeasonFacts, team_id: int) -> LastGame:
    game = facts.last_game(team_id)
    return LastGame(
        game_pk=game.game_pk,
        date=game.game_date,
        game_type=game.game_type,  # type: ignore[arg-type]
        away=GameSide(team_id=game.away_team_id, score=game.away_score),
        home=GameSide(team_id=game.home_team_id, score=game.home_score),
        pitchers=[
            GamePitcher(
                pitcher_id=row.pitcher_id, name=row.pitcher_name, started=row.official_started,
                era=_era(facts, row.pitcher_id), **_line(row),
            )
            for row in facts.by_game_team[(game.game_pk, team_id)]
        ],
    )


def pitcher_totals(
    facts: SeasonFacts, pitcher_id: int, rows: list[AppearanceRecord],
) -> dict[str, int | str]:
    return {
        "pitcher_id": pitcher_id,
        "name": facts.pitcher_name(pitcher_id),
        "games": len(rows),
        "starts": sum(row.official_started for row in rows),
        "adjusted_sp": sum(row.pitches for row in rows if row.adjusted_role == "SP"),
        "adjusted_rp": sum(row.pitches for row in rows if row.adjusted_role == "RP"),
        **sum_line(rows),
    }


def record(facts: SeasonFacts, team_id: int) -> tuple[int, int]:
    """Regular-season wins and losses from final scores."""
    wins = losses = 0
    for game in facts.games.values():
        if game.game_type != "R" or team_id not in (game.away_team_id, game.home_team_id):
            continue
        margin = game.home_score - game.away_score
        if game.away_team_id == team_id:
            margin = -margin
        wins += margin > 0
        losses += margin < 0
    return wins, losses


def team_report(
    facts: SeasonFacts, team_id: int, board: BullpenBoard, ranks: dict[int, LeagueRank],
) -> TeamReport:
    as_of_date = facts.as_of_date(team_id)
    wins, losses = record(facts, team_id)
    by_pitcher: dict[int, list[AppearanceRecord]] = {}
    for row in facts.by_team[team_id]:
        if facts.is_regular(row):
            by_pitcher.setdefault(row.pitcher_id, []).append(row)
    staff = [
        PitcherTotals(**pitcher_totals(facts, pitcher_id, rows))  # type: ignore[arg-type]
        for pitcher_id, rows in by_pitcher.items()
    ]
    rotation = sorted(
        (
            row for row in facts.roster_by_team.get(team_id, {}).values()
            if row.depth_role == "SP" and row.status_code == "A"
        ),
        key=lambda row: row.depth_order or 0,
    )
    upcoming = _next_game(facts, team_id)
    return TeamReport(
        team_id=team_id,
        as_of_date=as_of_date,
        wins=wins,
        losses=losses,
        last_game=_last_game(facts, team_id),
        next_game=upcoming,
        bullpen=board,
        bullpen_rank=ranks.get(team_id),
        opponent_bullpen_rank=ranks.get(upcoming.opponent_id) if upcoming else None,
        rotation=[
            _rotation_arm(facts, row.pitcher_id, row.pitcher_name, as_of_date, board.dates) for row in rotation
        ],
        staff=sorted(staff, key=lambda row: (-row.pitches, row.name)),
    )
