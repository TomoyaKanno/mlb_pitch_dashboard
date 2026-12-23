"""Build every JSON file the site loads from validated season snapshots."""
from __future__ import annotations

import argparse
import json
import os
import shutil
from collections import Counter
from collections.abc import Iterator
from dataclasses import asdict
from datetime import date
from pathlib import Path
from typing import Any

from .check import check_persisted_snapshot
from .classify import load_role_overrides
from .clubs import CLUBS
from .contract import Club, Meta, SnapshotStatus
from .portraits import portraits_available
from .replay import offseason_replay, rewind, rewind_manifest
from .schema import SCHEMA_VERSION, Snapshot
from .storage import load_snapshot
from .validation import snapshot_coverage
from .views.bullpen import bullpen_board, bullpen_ranks, bullpens_report
from .views.facts import SeasonFacts
from .views.pitchers import SeasonCurves, pitcher_report, pitchers_report
from .views.reviews import reviews_report
from .views.season import season_report, trends_report
from .views.team import team_report

HISTORY_SEASONS = 3


class NotPublishable(ValueError):
    """Raised when a valid snapshot cannot fill every page yet."""


def build_files(
    current: Snapshot,
    history: list[Snapshot],
    manifest: dict[str, Any],
    *,
    favorite_team_ids: list[int],
    overrides: dict[str, dict[str, str]],
    data_commit: str | None,
    replay_date: date | None = None,
    portraits: bool = True,
) -> Iterator[tuple[str, Any]]:
    """Yield ``(path, read model)`` for the whole site."""
    if manifest["result"] == "failed":
        raise NotPublishable("the latest refresh failed; keeping the published site")
    facts = SeasonFacts(current)
    if set(facts.club_names) != set(CLUBS):
        raise NotPublishable(
            f"all {len(CLUBS)} clubs need a completed game; {len(facts.club_names)} have one"
        )

    yield "meta.json", Meta(
        schema_version=SCHEMA_VERSION,
        season=current.season,
        generated_at=manifest["generated_at"],
        data_commit=data_commit,
        status=SnapshotStatus(result=manifest["result"], **snapshot_coverage(current)),
        regular_season_end=manifest["season_dates"]["regular_end"],
        postseason_end=manifest["season_dates"]["postseason_end"],
        replay_date=replay_date.isoformat() if replay_date else None,
        favorite_team_ids=favorite_team_ids,
        portraits=portraits,
        clubs=[
            Club(team_id=team_id, name=name, **CLUBS[team_id]._asdict())
            for team_id, name in sorted(facts.club_names.items(), key=lambda item: item[1])
        ],
    )
    boards = {team_id: bullpen_board(facts, team_id) for team_id in CLUBS}
    bullpens = bullpens_report(facts, boards)
    ranks = bullpen_ranks(bullpens)
    for team_id, board in boards.items():
        path = f"teams/{CLUBS[team_id].abbreviation.lower()}.json"
        yield path, team_report(facts, team_id, board, ranks)
    yield "bullpens.json", bullpens
    yield "season.json", season_report(facts)
    yield "trends.json", trends_report(facts)
    yield "pitchers.json", pitchers_report(facts)
    curves = [SeasonCurves(SeasonFacts(snapshot)) for snapshot in history] + [SeasonCurves(facts)]
    for pitcher_id in facts.pitchers:
        yield f"pitchers/{pitcher_id}.json", pitcher_report(facts, curves, pitcher_id)
    yield "reviews.json", reviews_report(facts, overrides, manifest["role_reviewed_through"])


def _load(data_dir: Path, season: int) -> Snapshot:
    check_persisted_snapshot(data_dir, season)
    return load_snapshot(data_dir, season)


def _busiest_pitchers(snapshot: Snapshot) -> tuple[int, int]:
    """Two established pitchers, whose photos MLB certainly has."""
    pitches: Counter[int] = Counter()
    for row in snapshot.appearances.values():
        pitches[row.pitcher_id] += row.pitches
    (first, _), (second, _) = pitches.most_common(2)
    return first, second


def export_site(
    data_dir: Path, out_dir: Path, config: dict[str, Any], overrides_path: Path, as_of: date | None = None,
) -> int:
    season = int(config["season"])
    current = _load(data_dir, season)
    manifest = json.loads((data_dir / "seasons" / str(season) / "manifest.json").read_text())
    if as_of is not None:
        current, manifest = rewind(current, as_of), rewind_manifest(manifest, as_of)
    sites = {out_dir: (current, manifest)}
    replay_date = offseason_replay(manifest)
    if replay_date is not None:
        sites[out_dir / "replay"] = rewind(current, replay_date), rewind_manifest(manifest, replay_date)
    history = [_load(data_dir, year) for year in range(season - HISTORY_SEASONS, season)]
    overrides = load_role_overrides(overrides_path, season).overrides
    portraits = portraits_available(_busiest_pitchers(current))
    shutil.rmtree(out_dir, ignore_errors=True)
    count = 0
    for folder, (snapshot, its_manifest) in sites.items():
        for path, model in build_files(
            snapshot,
            history,
            its_manifest,
            favorite_team_ids=config["favorite_team_ids"],
            overrides=overrides,
            data_commit=os.getenv("DASHBOARD_DATA_SHA"),
            replay_date=replay_date,
            portraits=portraits,
        ):
            target = folder / path
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(asdict(model), separators=(",", ":"), ensure_ascii=False))
            count += 1
    return count


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-dir", type=Path, required=True, help="Checkout of the data branch")
    parser.add_argument("--out-dir", type=Path, default=Path("web/public/data"))
    parser.add_argument("--config", type=Path, default=Path("config/dashboard.json"))
    parser.add_argument("--overrides", type=Path, default=Path("config/role_overrides.json"))
    parser.add_argument(
        "--as-of", type=date.fromisoformat, help="Replay the morning of this date (development only)",
    )
    args = parser.parse_args()
    config = json.loads(args.config.read_text())
    count = export_site(args.data_dir, args.out_dir, config, args.overrides, args.as_of)
    print(f"Exported {count} files for {config['season']} to {args.out_dir}")


if __name__ == "__main__":
    main()
