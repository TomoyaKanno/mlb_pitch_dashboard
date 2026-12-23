from __future__ import annotations

from collections import Counter

from ..classify import BULK_BEHIND_OPENER, OPENER, STARTER_BULK, Overrides
from ..contract import ReviewsReport, RoleDecision, StaffUse
from ..schema import AppearanceRecord
from .facts import SeasonFacts


def reviews_report(
    facts: SeasonFacts, overrides: Overrides, reviewed_through: str | None,
) -> ReviewsReport:
    """Every manual role decision, and the flagged outings still waiting for one.

    ``needs_review`` survives a review that agreed with the automatic role, so
    only flags dated after the review marker are pending.
    """

    def decision(row: AppearanceRecord, reason: str) -> RoleDecision:
        return RoleDecision(
            date=row.game_date,
            game_pk=row.game_pk,
            team_id=row.team_id,
            pitcher_id=row.pitcher_id,
            official_role="SP" if row.official_started else "RP",
            adjusted_role=row.adjusted_role,  # type: ignore[arg-type]
            reason=reason,
            staff=[
                StaffUse(pitcher_id=other.pitcher_id, name=other.pitcher_name, pitches=other.pitches)
                for other in facts.by_game_team[(row.game_pk, row.team_id)]
            ],
        )

    newest_first = list(reversed(facts.regular))
    reasons = Counter(row.classification_reason for row in facts.regular)
    return ReviewsReport(
        reviewed_through=reviewed_through,
        automatic_openers=reasons[OPENER],
        automatic_bulk=reasons[BULK_BEHIND_OPENER] + reasons[STARTER_BULK],
        decisions=[
            decision(row, overrides[key]["reason"])
            for row in newest_first
            if (key := f"{row.game_pk}:{row.pitcher_id}") in overrides
        ],
        pending=[
            decision(row, row.classification_reason)
            for row in newest_first
            if row.needs_review and (reviewed_through is None or row.game_date > reviewed_through)
        ],
    )
