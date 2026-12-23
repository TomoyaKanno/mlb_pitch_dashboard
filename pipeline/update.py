"""Refreshes one season from MLB and saves it for the site to build from."""
from __future__ import annotations

import argparse
import asyncio
import json
from collections.abc import Callable
from dataclasses import asdict, dataclass, replace
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from .classify import Classification, Overrides, classify_appearances, load_role_overrides
from .mlb import MLBClient, eastern_today, fetch_box_scores
from .schema import (
    REGULAR_SEASON,
    AppearanceRecord,
    FetchStateRecord,
    GameRecord,
    NextGameRecord,
    RosterPitcherRecord,
    SeasonDates,
    Snapshot,
)
from .storage import load_snapshot, season_dir, write_snapshot
from .validation import SnapshotValidationError, snapshot_coverage, validate_snapshot


@dataclass(frozen=True, slots=True)
class RefreshSummary:
    season: int
    result: str
    generated_at: str
    api_calls: int
    scheduled_games: int
    games_requested: int
    games_fetched: int
    games_failed: int
    current_games: int
    stale_games: int
    missing_games: int
    season_dates: SeasonDates
    # Recorded with the snapshot so the marker always describes the
    # classifications actually persisted, not the source checkout's config.
    role_reviewed_through: str | None


def games_to_refresh(
    games: list[GameRecord],
    snapshot: Snapshot,
    *,
    force: bool,
    reconcile_days: int,
    as_of: date,
) -> list[GameRecord]:
    cutoff = (as_of - timedelta(days=reconcile_days)).isoformat()
    games_with_data = {row.game_pk for row in snapshot.appearances.values()}

    def is_pending(game: GameRecord) -> bool:
        state = snapshot.fetch_state.get(game.game_pk)
        return (
            force
            or state is None
            or state.fetch_status == "failed"
            or game.game_pk not in games_with_data
            or game.game_date >= cutoff
        )

    return [game for game in games if is_pending(game)]


def refresh_skip_reason(
    *,
    today: date,
    dates: SeasonDates,
    reconcile_days: int,
    manifest: dict[str, Any] | None,
) -> str | None:
    """Return why a scheduled refresh has nothing to do, or None when it is due.

    Every day from opening day through the World Series is due. Afterwards,
    refresh continues until a complete snapshot was generated on or after the
    last day the final games fall inside the reconciliation window, so a missed
    or failed run near the end is caught up instead of abandoned.
    """
    if today < date.fromisoformat(dates.regular_start):
        return f"regular season starts {dates.regular_start}"
    season_end = date.fromisoformat(dates.postseason_end)
    if today <= season_end or manifest is None or manifest["result"] != "complete":
        return None
    # Refresh plans the reconciliation window from the UTC date of the run, so
    # compare against the UTC date the snapshot was generated.
    generated = datetime.fromisoformat(manifest["generated_at"]).date()
    if generated < season_end + timedelta(days=reconcile_days):
        return None
    return (
        f"season ended {dates.postseason_end}; "
        f"complete snapshot reconciled on {generated.isoformat()}"
    )


async def scheduled_skip_reason(
    season: int,
    data_dir: Path,
    *,
    reconcile_days: int,
    now: datetime | None = None,
    client_factory: Callable[[], Any] = MLBClient,
) -> str | None:
    manifest_path = season_dir(data_dir, season) / "manifest.json"
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else None
    async with client_factory() as client:
        dates = await client.season_dates(season)
    return refresh_skip_reason(
        today=eastern_today(now), dates=dates, reconcile_days=reconcile_days, manifest=manifest,
    )


def _classify(snapshot: Snapshot, overrides: Overrides) -> None:
    """Attach adjusted roles to every appearance.

    Role adjustment describes regular-season staff plans. Postseason games keep
    MLB's official role and never influence a regular-season classification.
    """
    classifications = classify_appearances(
        (row for row in snapshot.appearances.values() if snapshot.games[row.game_pk].game_type == REGULAR_SEASON),
        overrides,
    )

    def classified(row: AppearanceRecord) -> AppearanceRecord:
        value = classifications.get(row.key) or Classification(
            "SP" if row.official_started else "RP", "postseason official role"
        )
        return replace(
            row,
            adjusted_role=value.role,
            classification_reason=value.reason,
            needs_review=value.needs_review,
        )

    snapshot.appearances = {key: classified(row) for key, row in snapshot.appearances.items()}


def _keyed(rows: list[Any], key: Callable[[Any], Any], message: str) -> dict[Any, Any]:
    result = {key(row): row for row in rows}
    if len(result) != len(rows):
        raise SnapshotValidationError(message)
    return result


async def _refresh_rosters(
    client: Any, persisted: dict[tuple[int, int], RosterPitcherRecord], next_games: list[NextGameRecord],
) -> dict[tuple[int, int], RosterPitcherRecord]:
    """Refresh rosters for teams with a game ahead and keep the rest as they were.

    A team's roster context belongs to its latest games. Once its season ends,
    free agency and trades would otherwise rewrite the bullpen that finished it.
    """
    playing = {row.team_id: row.team_name for row in next_games}
    fetched = await asyncio.gather(
        *(client.team_pitching_roster(team_id, name) for team_id, name in playing.items())
    )
    current = _keyed(
        [row for rows in fetched for row in rows],
        lambda row: row.key,
        "pitching roster contains duplicate team/pitcher rows",
    )
    return {key: row for key, row in persisted.items() if row.team_id not in playing} | current


async def update_season(
    season: int,
    data_dir: Path,
    *,
    force: bool = False,
    reconcile_days: int = 7,
    overrides: Overrides | None = None,
    role_reviewed_through: str | None = None,
    now: datetime | None = None,
    client_factory: Callable[[], Any] = MLBClient,
) -> RefreshSummary:
    now = now or datetime.now(timezone.utc)
    attempted_at = now.astimezone(timezone.utc).isoformat()
    overrides = overrides or {}
    snapshot = load_snapshot(data_dir, season)

    async with client_factory() as client:
        season_dates = await client.season_dates(season)
        games = _keyed(
            await client.completed_games(season),
            lambda game: game.game_pk,
            "schedule contains duplicate game identifiers",
        )
        disappeared = set(snapshot.games) - set(games)
        if disappeared:
            raise SnapshotValidationError(
                f"schedule lost {len(disappeared)} previously completed games; refusing to overwrite snapshot"
            )
        # MLB lists undecided postseason opponents under placeholder clubs.
        clubs = {team_id for game in games.values() for team_id in (game.away_team_id, game.home_team_id)}
        upcoming = [row for row in await client.upcoming_games(season) if row.team_id in clubs]
        snapshot.games = games
        snapshot.next_games = _keyed(
            upcoming, lambda row: row.team_id, "upcoming schedule contains duplicate teams",
        )
        snapshot.roster_pitchers = await _refresh_rosters(client, snapshot.roster_pitchers, upcoming)

        pending = games_to_refresh(
            list(games.values()), snapshot, force=force, reconcile_days=reconcile_days, as_of=now.date(),
        )
        fetched, errors = await fetch_box_scores(client, pending)
        api_calls = client.api_calls

    snapshot.appearances = {
        key: row for key, row in snapshot.appearances.items() if row.game_pk not in fetched
    } | _keyed(
        [row for rows in fetched.values() for row in rows],
        lambda row: row.key,
        "duplicate appearance returned by MLB",
    )
    for game in pending:
        previous = snapshot.fetch_state.get(game.game_pk)
        error = errors.get(game.game_pk)
        snapshot.fetch_state[game.game_pk] = FetchStateRecord(
            game_pk=game.game_pk,
            fetch_status="failed" if error else "success",
            last_attempt_at=attempted_at,
            last_success_at=(previous.last_success_at if previous else None) if error else attempted_at,
            last_error=error,
            attempt_count=(previous.attempt_count if previous else 0) + 1,
        )

    _classify(snapshot, overrides)
    # Overrides are the audited record of manual review; a key that matches no
    # persisted appearance is a typo or a wrong-season entry, never a no-op.
    unmatched = set(overrides) - {
        f"{row.game_pk}:{row.pitcher_id}" for row in snapshot.appearances.values()
    }
    if unmatched:
        raise SnapshotValidationError(
            "role overrides reference no persisted appearance: " + ", ".join(sorted(unmatched))
        )
    validate_snapshot(snapshot)

    coverage = snapshot_coverage(snapshot)
    summary = RefreshSummary(
        season=season,
        result=_result(len(pending), len(errors), coverage["current_games"]),
        generated_at=attempted_at,
        api_calls=api_calls,
        games_requested=len(pending),
        games_fetched=len(fetched),
        games_failed=len(errors),
        season_dates=season_dates,
        role_reviewed_through=role_reviewed_through,
        **coverage,
    )
    write_snapshot(snapshot, asdict(summary), data_dir)
    return summary


def _result(requested: int, failed: int, current: int) -> str:
    if not failed:
        return "complete"
    return "failed" if failed == requested and not current else "partial"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--season", required=True, type=int)
    parser.add_argument("--data-dir", required=True, type=Path)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--reconcile-days", type=int, default=7)
    parser.add_argument("--overrides", type=Path, default=Path("config/role_overrides.json"))
    parser.add_argument(
        "--only-when-due",
        action="store_true",
        help="Skip outside the season once its final reconciliation is complete",
    )
    args = parser.parse_args()
    if args.only_when_due and not args.force:
        reason = asyncio.run(
            scheduled_skip_reason(args.season, args.data_dir, reconcile_days=args.reconcile_days)
        )
        if reason is not None:
            print(json.dumps({"reason": reason, "result": "skipped", "season": args.season}, indent=2))
            return
    overrides_file = load_role_overrides(args.overrides, args.season)
    summary = asyncio.run(
        update_season(
            args.season,
            args.data_dir,
            force=args.force,
            reconcile_days=args.reconcile_days,
            overrides=overrides_file.overrides,
            role_reviewed_through=overrides_file.reviewed_through,
        )
    )
    print(json.dumps(asdict(summary), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
