from __future__ import annotations

import asyncio
import json
from datetime import date, datetime, timezone
from dataclasses import replace

import pytest

from pipeline.schema import FetchStateRecord, SeasonDates, Snapshot
from pipeline.storage import load_snapshot
from pipeline.update import games_to_refresh, refresh_skip_reason, scheduled_skip_reason, update_season
from pipeline.validation import SnapshotValidationError
from tests.factories import AWAY, HOME, NOW, appearance, boxscore as rows_for, game, next_game, roster

DATES = SeasonDates("2026-03-25", "2026-09-27", "2026-10-28")


def boxscore(game_pk: int):
    return rows_for(game(game_pk, {1: "2026-06-01", 2: "2026-06-02"}[game_pk]))


class FakeClient:
    def __init__(self, schedule, boxes, failures=None, next_games=None, rosters=None):
        self.schedule = schedule
        self.boxes = boxes
        self.failures = failures or set()
        self.next_games = next_games or []
        self.rosters = rosters or []
        self.api_calls = 0

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_):
        return None

    async def season_dates(self, season):
        self.api_calls += 1
        return DATES

    async def completed_games(self, season):
        self.api_calls += 1
        return self.schedule

    async def upcoming_games(self, season):
        self.api_calls += 1
        return self.next_games

    async def team_pitching_roster(self, team_id, team_name):
        self.api_calls += 1
        return [row for row in self.rosters if row.team_id == team_id]

    async def boxscore_appearances(self, value):
        self.api_calls += 1
        if value.game_pk in self.failures:
            raise RuntimeError("temporary MLB failure")
        return [
            replace(row, game_date=value.game_date, game_pk=value.game_pk)
            for row in self.boxes[value.game_pk]
        ]


def factory(schedule, boxes, failures=None, next_games=None, rosters=None):
    return lambda: FakeClient(schedule, boxes, failures, next_games, rosters)


def test_bootstrap_then_incremental_run_only_loads_schedule(tmp_path):
    schedule = [game(1, "2026-06-01"), game(2, "2026-06-02")]
    boxes = {1: boxscore(1), 2: boxscore(2)}
    first = asyncio.run(
        update_season(2026, tmp_path, reconcile_days=0, now=NOW, client_factory=factory(schedule, boxes))
    )
    second = asyncio.run(
        update_season(
            2026, tmp_path, reconcile_days=0, now=NOW,
            client_factory=factory(schedule, boxes),
            role_reviewed_through="2026-08-08",
        )
    )

    assert first.api_calls == 5  # dates, schedule, upcoming, two boxscores
    assert first.games_requested == 2
    assert second.api_calls == 3
    assert second.games_requested == 0
    snapshot = load_snapshot(tmp_path, 2026)
    assert len(snapshot.games) == 2
    assert len(snapshot.appearances) == 6
    assert (tmp_path / "seasons/2026/games/2026-06.jsonl").exists()
    manifest = json.loads((tmp_path / "seasons/2026/manifest.json").read_text())
    # The marker persists with the snapshot whose classifications it describes.
    assert manifest["role_reviewed_through"] == "2026-08-08"


def test_recent_failure_preserves_last_known_good_data_as_stale(tmp_path):
    schedule = [game(1, "2026-07-19")]
    boxes = {1: boxscore(1)}
    asyncio.run(
        update_season(2026, tmp_path, reconcile_days=7, now=NOW, client_factory=factory(schedule, boxes))
    )
    summary = asyncio.run(
        update_season(
            2026,
            tmp_path,
            reconcile_days=7,
            now=NOW,
            client_factory=factory(schedule, boxes, failures={1}),
        )
    )

    snapshot = load_snapshot(tmp_path, 2026)
    assert len(snapshot.appearances) == 3
    assert snapshot.fetch_state[1].fetch_status == "failed"
    assert snapshot.fetch_state[1].last_success_at is not None
    assert snapshot.fetch_state[1].attempt_count == 2
    assert summary.result == "failed"
    assert summary.stale_games == 1
    assert summary.missing_games == 0


def test_first_failure_is_missing_and_successful_retry_becomes_current(tmp_path):
    schedule = [game(1, "2026-06-01")]
    boxes = {1: boxscore(1)}

    failed = asyncio.run(
        update_season(
            2026,
            tmp_path,
            reconcile_days=0,
            now=NOW,
            client_factory=factory(schedule, boxes, failures={1}),
        )
    )
    failed_snapshot = load_snapshot(tmp_path, 2026)

    assert failed.result == "failed"
    assert failed.current_games == 0
    assert failed.stale_games == 0
    assert failed.missing_games == 1
    assert failed_snapshot.appearances == {}
    assert failed_snapshot.fetch_state[1].fetch_status == "failed"
    assert failed_snapshot.fetch_state[1].last_success_at is None
    assert failed_snapshot.fetch_state[1].last_error == "RuntimeError: temporary MLB failure"
    assert failed_snapshot.fetch_state[1].attempt_count == 1

    recovered = asyncio.run(
        update_season(
            2026,
            tmp_path,
            reconcile_days=0,
            now=NOW,
            client_factory=factory(schedule, boxes),
        )
    )
    recovered_snapshot = load_snapshot(tmp_path, 2026)

    assert recovered.result == "complete"
    assert recovered.current_games == 1
    assert recovered.stale_games == 0
    assert recovered.missing_games == 0
    assert recovered_snapshot.fetch_state[1].fetch_status == "success"
    assert recovered_snapshot.fetch_state[1].last_error is None
    assert recovered_snapshot.fetch_state[1].last_success_at == NOW.isoformat()
    assert recovered_snapshot.fetch_state[1].attempt_count == 2
    assert len(recovered_snapshot.appearances) == 3


def test_new_game_failure_is_partial_when_prior_games_remain_current(tmp_path):
    existing_schedule = [game(1, "2026-06-01")]
    boxes = {1: boxscore(1), 2: boxscore(2)}
    asyncio.run(
        update_season(
            2026,
            tmp_path,
            reconcile_days=0,
            now=NOW,
            client_factory=factory(existing_schedule, boxes),
        )
    )

    summary = asyncio.run(
        update_season(
            2026,
            tmp_path,
            reconcile_days=0,
            now=NOW,
            client_factory=factory(
                [*existing_schedule, game(2, "2026-06-02")],
                boxes,
                failures={2},
            ),
        )
    )

    assert summary.result == "partial"
    assert summary.games_requested == 1
    assert summary.current_games == 1
    assert summary.stale_games == 0
    assert summary.missing_games == 1


def test_refresh_plan_includes_missing_failed_and_recent_games():
    old, recent, failed, unseen = (
        game(1, "2026-06-01"), game(2, "2026-07-19"), game(3, "2026-06-01"), game(4, "2026-06-01"),
    )
    games = [old, recent, failed, unseen]
    snapshot = Snapshot(season=2026)
    for row, status in ((old, "success"), (recent, "success"), (failed, "failed")):
        snapshot.fetch_state[row.game_pk] = FetchStateRecord(
            row.game_pk, status, NOW.isoformat(), NOW.isoformat(), None, 1,
        )
        pitched = appearance(row, AWAY, 11, 80, started=True)
        snapshot.appearances[pitched.key] = pitched

    def planned(**options):
        return games_to_refresh(games, snapshot, reconcile_days=7, as_of=NOW.date(), **options)

    assert planned(force=False) == [recent, failed, unseen]
    assert planned(force=True) == games


def test_refresh_rejects_negative_reconciliation_window(tmp_path):
    with pytest.raises(ValueError, match="reconcile_days"):
        asyncio.run(update_season(2026, tmp_path, reconcile_days=-1, now=NOW))


@pytest.mark.parametrize(
    ("duplicate", "message"),
    [
        ("schedule", "duplicate game identifiers"),
        ("next-games", "upcoming schedule contains duplicate teams"),
        ("roster", "pitching roster contains duplicate team/pitcher rows"),
    ],
)
def test_refresh_rejects_duplicate_upstream_records(tmp_path, duplicate, message):
    schedule = [game(1, "2026-06-01")]
    next_games = [next_game(AWAY, "2026-06-02", schedule_date="2026-06-01")]
    rosters = [roster(AWAY, 11, "SP")]
    if duplicate == "schedule":
        schedule *= 2
    elif duplicate == "next-games":
        next_games *= 2
    else:
        rosters *= 2

    with pytest.raises(SnapshotValidationError, match=message):
        asyncio.run(
            update_season(
                2026,
                tmp_path,
                reconcile_days=0,
                now=NOW,
                client_factory=factory(
                    schedule,
                    {1: boxscore(1)},
                    next_games=next_games,
                    rosters=rosters,
                ),
            )
        )


def test_refresh_rejects_duplicate_appearance_from_boxscore(tmp_path):
    rows = boxscore(1)
    boxes = {1: [rows[0], rows[0], *rows[1:]]}

    with pytest.raises(SnapshotValidationError, match="duplicate appearance returned by MLB"):
        asyncio.run(
            update_season(
                2026,
                tmp_path,
                reconcile_days=0,
                now=NOW,
                client_factory=factory([game(1, "2026-06-01")], boxes),
            )
        )


def test_refresh_applies_matched_override_and_rejects_unmatched_keys(tmp_path):
    schedule = [game(1, "2026-06-01")]
    boxes = {1: boxscore(1)}

    asyncio.run(
        update_season(
            2026, tmp_path, reconcile_days=0, now=NOW,
            client_factory=factory(schedule, boxes),
            overrides={"1:11": {"role": "RP", "reason": "reviewed opener"}},
        )
    )
    snapshot = load_snapshot(tmp_path, 2026)
    assert snapshot.appearances[(1, 100, 11)].adjusted_role == "RP"
    assert snapshot.appearances[(1, 100, 11)].classification_reason == "manual override"

    with pytest.raises(SnapshotValidationError, match=r"no persisted appearance: 999:999"):
        asyncio.run(
            update_season(
                2026, tmp_path, reconcile_days=0, now=NOW,
                client_factory=factory(schedule, boxes),
                overrides={"999:999": {"role": "SP", "reason": "typo'd id"}},
            )
        )


def test_schedule_regression_is_rejected_before_writing(tmp_path):
    schedule = [game(1, "2026-06-01")]
    boxes = {1: boxscore(1)}
    asyncio.run(
        update_season(2026, tmp_path, reconcile_days=0, now=NOW, client_factory=factory(schedule, boxes))
    )

    with pytest.raises(SnapshotValidationError, match="previously completed"):
        asyncio.run(
            update_season(2026, tmp_path, reconcile_days=0, now=NOW, client_factory=factory([], {}))
        )



def test_refresh_persists_next_games_and_ignores_placeholder_clubs(tmp_path):
    placeholder = next_game(5555, "2026-07-21", schedule_date="2026-07-20", opponent_id=AWAY)
    ahead = next_game(
        AWAY, "2026-07-21", schedule_date="2026-07-20",
        probable_pitcher_id=11, probable_pitcher_name="Away Probable",
    )
    asyncio.run(
        update_season(
            2026, tmp_path, reconcile_days=0, now=NOW,
            client_factory=factory(
                [game(1, "2026-06-01")], {1: boxscore(1)}, next_games=[ahead, placeholder],
            ),
        )
    )

    assert load_snapshot(tmp_path, 2026).next_games == {AWAY: ahead}


def test_rosters_refresh_for_teams_still_playing_and_freeze_for_the_rest(tmp_path):
    """Free agency must not rewrite the bullpen that finished a team's season."""
    schedule, boxes = [game(1, "2026-06-01")], {1: boxscore(1)}
    in_season = [roster(AWAY, 21, "RP"), roster(HOME, 31, "RP")]
    winter = [roster(AWAY, 21, "RP", status="D15"), roster(HOME, 99, "RP")]

    def refresh(rosters, teams):
        asyncio.run(
            update_season(
                2026, tmp_path, reconcile_days=0, now=NOW,
                client_factory=factory(
                    schedule, boxes, rosters=rosters,
                    next_games=[next_game(team, "2026-07-21", schedule_date="2026-07-20") for team in teams],
                ),
            )
        )
        return load_snapshot(tmp_path, 2026).roster_pitchers

    assert set(refresh(in_season, [AWAY, HOME])) == {(AWAY, 21), (HOME, 31)}
    after = refresh(winter, [AWAY])
    assert after[(AWAY, 21)].status_code == "D15"
    assert set(after) == {(AWAY, 21), (HOME, 31)}
    assert refresh(winter, []) == after


def test_postseason_games_keep_official_roles_and_never_need_review(tmp_path):
    schedule = [game(1, "2026-06-01"), game(2, "2026-10-08", game_type="D")]
    long_relief = appearance(schedule[1], AWAY, 50, 70)
    asyncio.run(
        update_season(
            2026, tmp_path, reconcile_days=0, now=NOW,
            client_factory=factory(schedule, {1: boxscore(1), 2: [*boxscore(2)[::2], long_relief]}),
        )
    )

    row = load_snapshot(tmp_path, 2026).appearances[(2, AWAY, 50)]
    assert (row.adjusted_role, row.classification_reason, row.needs_review) == (
        "RP", "postseason official role", False,
    )


def skip_reason(today: date, manifest: dict | None, reconcile_days: int = 7) -> str | None:
    return refresh_skip_reason(today=today, dates=DATES, reconcile_days=reconcile_days, manifest=manifest)


def manifest(result: str, generated_at: str) -> dict:
    return {"result": result, "generated_at": generated_at}


def test_refresh_is_due_from_opening_day_through_the_world_series():
    complete = manifest("complete", "2026-10-28T09:17:00+00:00")

    assert skip_reason(date(2026, 3, 24), None) == "regular season starts 2026-03-25"
    assert skip_reason(date(2026, 3, 25), None) is None
    assert skip_reason(date(2026, 10, 28), complete) is None


def test_refresh_continues_after_season_until_final_reconciliation_completes():
    # The final games remain inside the 7-day window through November 4 UTC.
    assert skip_reason(date(2026, 11, 4), manifest("complete", "2026-11-03T09:30:00+00:00")) is None
    assert skip_reason(date(2026, 11, 5), manifest("complete", "2026-11-04T09:30:00+00:00")) == (
        "season ended 2026-10-28; complete snapshot reconciled on 2026-11-04"
    )


@pytest.mark.parametrize(
    "stored",
    [
        None,
        manifest("complete", "2026-10-29T09:30:00+00:00"),  # outage left it inside the window
        manifest("partial", "2026-11-20T09:30:00+00:00"),
        manifest("failed", "2026-11-20T09:30:00+00:00"),
    ],
)
def test_refresh_catches_up_when_the_final_window_was_missed_or_incomplete(stored):
    assert skip_reason(date(2026, 11, 22), stored) is None


def test_scheduled_skip_reason_reads_persisted_manifest(tmp_path):
    finished = datetime(2026, 11, 4, 9, 30, tzinfo=timezone.utc)
    clients = factory([game(1, "2026-06-01")], {1: boxscore(1)})
    asyncio.run(update_season(2026, tmp_path, now=finished, client_factory=clients))

    def check(now: datetime, data_dir=tmp_path) -> str | None:
        return asyncio.run(
            scheduled_skip_reason(2026, data_dir, reconcile_days=7, now=now, client_factory=clients)
        )

    assert check(datetime(2026, 11, 6, 11, tzinfo=timezone.utc)) is not None
    # 02:00 UTC on October 29 is still World Series day in Eastern time.
    assert check(datetime(2026, 10, 29, 2, tzinfo=timezone.utc)) is None
    assert check(finished, tmp_path / "empty") is None
