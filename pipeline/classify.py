"""Decides whether each outing was a starter's job or a reliever's."""
from __future__ import annotations

import json
import re
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from statistics import median

from .schema import AppearanceRecord

WINDOW_DAYS = 28
OPENER = "relief-dominant opener"
BULK_BEHIND_OPENER = "bulk behind relief-dominant opener"
STARTER_BULK = "starter-identity bulk appearance"

# "game_pk:pitcher_id" to a role and the reason for it.
Overrides = dict[str, dict[str, str]]
_OVERRIDE_KEY = re.compile(r"[0-9]+:[0-9]+")


@dataclass(frozen=True)
class Classification:
    role: str
    reason: str
    needs_review: bool = False


@dataclass(frozen=True)
class RoleOverridesFile:
    """One season's reviewed exceptions plus its review marker."""

    overrides: Overrides
    reviewed_through: str | None


def load_role_overrides(path: Path, season: int) -> RoleOverridesFile:
    """Read one season's overrides from the season-keyed config.

    The whole file is validated strictly on every load: this is the audited
    record of manual review decisions, so a malformed entry must fail the
    refresh rather than silently reverting to the heuristic classification.
    """
    payload = json.loads(path.read_text())
    if not isinstance(payload, dict) or set(payload) != {"seasons"}:
        raise ValueError(f"{path}: expected a single top-level 'seasons' object")
    seasons = payload["seasons"]
    if not isinstance(seasons, dict):
        raise ValueError(f"{path}: 'seasons' must be an object keyed by year")
    for season_key, entry in seasons.items():
        context = f"{path}: season {season_key!r}"
        if not re.fullmatch(r"[0-9]{4}", season_key):
            raise ValueError(f"{context} is not a four-digit year")
        if not isinstance(entry, dict) or set(entry) - {"overrides", "reviewed_through"}:
            raise ValueError(f"{context} allows only 'overrides' and 'reviewed_through'")
        reviewed = entry.get("reviewed_through")
        if reviewed is not None:
            try:
                date.fromisoformat(str(reviewed))
            except ValueError as exc:
                raise ValueError(f"{context} has an invalid reviewed_through date") from exc
        overrides = entry.get("overrides", {})
        if not isinstance(overrides, dict):
            raise ValueError(f"{context} overrides must be an object")
        for key, value in overrides.items():
            if not _OVERRIDE_KEY.fullmatch(key):
                raise ValueError(f"{context} override key {key!r} is not 'game_pk:pitcher_id'")
            if not isinstance(value, dict) or set(value) != {"role", "reason"}:
                raise ValueError(f"{context} override {key} must have exactly 'role' and 'reason'")
            if value["role"] not in {"SP", "RP"}:
                raise ValueError(f"{context} override {key} role must be 'SP' or 'RP'")
            if not isinstance(value["reason"], str) or not value["reason"].strip():
                raise ValueError(f"{context} override {key} needs a nonempty reason")
    entry = seasons.get(str(season), {})
    return RoleOverridesFile(entry.get("overrides", {}), entry.get("reviewed_through"))


def classify_appearances(
    rows: Iterable[AppearanceRecord], overrides: Overrides | None = None,
) -> dict[tuple[int, int, int], Classification]:
    """Classify appearances without treating outing length as role by itself.

    Starters come first, so a reliever can see whether his game's starter was
    classified a relief-dominant opener. When it was, the 45+-pitch second
    pitcher is the planned bulk man and is adjusted to SP; a manual override on
    the opener does not cascade, so the reviewer sets both halves of an
    overridden game explicitly.
    """
    overrides = overrides or {}
    by_pitcher: dict[int, list[tuple[int, AppearanceRecord]]] = defaultdict(list)
    staffs: dict[tuple[int, int], list[AppearanceRecord]] = defaultdict(list)
    for row in rows:
        by_pitcher[row.pitcher_id].append((date.fromisoformat(row.game_date).toordinal(), row))
        staffs[(row.game_pk, row.team_id)].append(row)
    for staff in staffs.values():
        staff.sort(key=lambda row: row.appearance_order)

    def nearby(row: AppearanceRecord) -> list[AppearanceRecord]:
        """The pitcher's other games within four weeks."""
        day = date.fromisoformat(row.game_date).toordinal()
        return [
            other for other_day, other in by_pitcher[row.pitcher_id]
            if other.game_pk != row.game_pk and abs(other_day - day) <= WINDOW_DAYS
        ]

    def start(row: AppearanceRecord, follower: AppearanceRecord | None) -> Classification:
        others = nearby(row)
        relief_pitches = [other.pitches for other in others if not other.official_started]
        relief_dominant = (
            len(others) >= 3
            and len(relief_pitches) / len(others) > 0.75
            and median(relief_pitches) <= 35
        )
        if relief_dominant and row.pitches <= 40 and follower is not None and follower.pitches >= 45:
            return Classification("RP", OPENER)
        return Classification("SP", "official starter")

    def relief(row: AppearanceRecord, behind_opener: bool) -> Classification:
        # An opener is only recognized when his follower threw 45+, so that
        # follower is the planned bulk man by the same evidence.
        if behind_opener:
            return Classification("SP", BULK_BEHIND_OPENER)
        if row.pitches >= 45 and any(other.official_started for other in nearby(row)):
            return Classification("SP", STARTER_BULK)
        if row.pitches >= 55:
            return Classification("RP", "long relief outing without MLB starter evidence", needs_review=True)
        return Classification("RP", "official reliever")

    result: dict[tuple[int, int, int], Classification] = {}
    for staff in staffs.values():
        for position, row in enumerate(staff):
            override = overrides.get(f"{row.game_pk}:{row.pitcher_id}")
            if override is not None:
                result[row.key] = Classification(override["role"], "manual override")
            elif row.official_started:
                result[row.key] = start(row, staff[position + 1] if position + 1 < len(staff) else None)
            else:
                result[row.key] = relief(row, position == 1 and result[staff[0].key].reason == OPENER)
    return result
