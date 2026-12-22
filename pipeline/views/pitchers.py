from __future__ import annotations

from collections import defaultdict

from ..contract import Outing, PitcherReport, PitcherRow, PitcherSeason, PitchersReport
from .facts import LINE_FIELDS, SeasonFacts, days_between
from .team import pitcher_totals


def pitchers_report(facts: SeasonFacts) -> PitchersReport:
    """One row per pitcher, following him across teams."""
    rows = []
    for pitcher_id, appearances in facts.by_pitcher.items():
        regular = [row for row in appearances if facts.is_regular(row)]
        rows.append(
            PitcherRow(
                team_id=facts.current_team_id(pitcher_id),
                postseason_pitches=sum(row.pitches for row in appearances if not facts.is_regular(row)),
                last_date=appearances[-1].game_date,
                **pitcher_totals(facts, pitcher_id, regular),  # type: ignore[arg-type]
            )
        )
    return PitchersReport(pitchers=sorted(rows, key=lambda row: (-row.pitches, row.name, row.pitcher_id)))


class SeasonCurves:
    """Regular-season pitches by day for every pitcher in one season.

    Days count from the season's first regular-season game, so the same point in
    two league calendars lines up.
    """

    def __init__(self, facts: SeasonFacts) -> None:
        dates = [game.game_date for game in facts.games.values() if game.game_type == "R"]
        opening_day = min(dates)
        self.season = facts.season
        self.season_days = days_between(opening_day, max(dates))
        self._days: dict[int, dict[int, int]] = defaultdict(lambda: defaultdict(int))
        for row in facts.regular:
            self._days[row.pitcher_id][days_between(opening_day, row.game_date)] += row.pitches

    def of(self, pitcher_id: int) -> PitcherSeason:
        """A season without MLB pitches is an explicit zero, never omitted."""
        days = self._days.get(pitcher_id, {})
        return PitcherSeason(
            season=self.season,
            season_days=self.season_days,
            total=sum(days.values()),
            days=list(days),
            pitches=list(days.values()),
        )


def pitcher_report(facts: SeasonFacts, curves: list[SeasonCurves], pitcher_id: int) -> PitcherReport:
    """One pitcher's current outings, newest first, and season-by-season curves."""
    return PitcherReport(
        pitcher_id=pitcher_id,
        name=facts.pitcher_name(pitcher_id),
        team_id=facts.current_team_id(pitcher_id),
        seasons=[curve.of(pitcher_id) for curve in curves],
        outings=[
            Outing(
                game_pk=row.game_pk,
                date=row.game_date,
                game_type=facts.games[row.game_pk].game_type,  # type: ignore[arg-type]
                team_id=row.team_id,
                opponent_id=facts.opponent_id(row),
                is_home=facts.games[row.game_pk].home_team_id == row.team_id,
                started=row.official_started,
                adjusted_role=row.adjusted_role,  # type: ignore[arg-type]
                **{name: getattr(row, name) for name in LINE_FIELDS},
            )
            for row in reversed(facts.by_pitcher.get(pitcher_id, []))
        ],
    )
