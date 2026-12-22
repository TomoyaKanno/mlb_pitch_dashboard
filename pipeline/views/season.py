from __future__ import annotations

from collections import defaultdict

from ..contract import CompleteGame, SeasonReport, TeamSeason, TeamTrend, TrendsReport
from ..schema import AppearanceRecord
from .facts import SeasonFacts
from .team import record


def _pitches(rows: list[AppearanceRecord], **match: object) -> int:
    return sum(row.pitches for row in rows if all(getattr(row, key) == value for key, value in match.items()))


def season_report(facts: SeasonFacts) -> SeasonReport:
    by_team: dict[int, list[AppearanceRecord]] = defaultdict(list)
    for row in facts.regular:
        by_team[row.team_id].append(row)

    teams = []
    for team_id, rows in by_team.items():
        wins, losses = record(facts, team_id)
        teams.append(
            TeamSeason(
                team_id=team_id,
                games=len({row.game_pk for row in rows}),
                wins=wins,
                losses=losses,
                total=_pitches(rows),
                official_sp=_pitches(rows, official_started=True),
                official_rp=_pitches(rows, official_started=False),
                adjusted_sp=_pitches(rows, adjusted_role="SP"),
                adjusted_rp=_pitches(rows, adjusted_role="RP"),
                bulk_to_sp=_pitches(rows, official_started=False, adjusted_role="SP"),
                opener_to_rp=_pitches(rows, official_started=True, adjusted_role="RP"),
            )
        )

    # Game grain, not day grain: a doubleheader can pair a complete game with a
    # bullpen game. One pitcher for the whole game is the definition.
    complete_games = [
        CompleteGame(
            date=rows[0].game_date,
            game_pk=game_pk,
            team_id=team_id,
            pitcher_id=rows[0].pitcher_id,
            name=rows[0].pitcher_name,
            pitches=rows[0].pitches,
        )
        for (game_pk, team_id), rows in facts.by_game_team.items()
        if len(rows) == 1 and facts.is_regular(rows[0])
    ]
    return SeasonReport(teams=sorted(teams, key=lambda team: team.team_id), complete_games=complete_games)


def trends_report(facts: SeasonFacts) -> TrendsReport:
    """Daily regular-season increments that sum exactly to the season rows."""
    dates = sorted({row.game_date for row in facts.regular})
    index = {day: position for position, day in enumerate(dates)}
    columns: dict[int, dict[str, list[int]]] = defaultdict(
        lambda: {name: [0] * len(dates) for name in ("games", "total", "official_sp", "adjusted_sp")}
    )
    for (_game_pk, team_id), rows in facts.by_game_team.items():
        if not facts.is_regular(rows[0]):
            continue
        day = index[rows[0].game_date]
        column = columns[team_id]
        column["games"][day] += 1
        column["total"][day] += _pitches(rows)
        column["official_sp"][day] += _pitches(rows, official_started=True)
        column["adjusted_sp"][day] += _pitches(rows, adjusted_role="SP")
    return TrendsReport(
        dates=dates,
        teams=[TeamTrend(team_id=team_id, **values) for team_id, values in sorted(columns.items())],
    )
