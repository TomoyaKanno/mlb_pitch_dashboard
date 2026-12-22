"""One-off: build the first dashboard-data-v2 snapshots. Removed before merge.

Every completed game is refetched because the new contract stores full pitching
lines, scores, and postseason games. Final 2026 rosters come from the snapshots
the old data branch saved at the time; MLB serves no historical depth charts.
"""
import asyncio
import json
import subprocess
import sys
from dataclasses import replace
from pathlib import Path

from pipeline.classify import load_role_overrides
from pipeline.mlb import MLBClient
from pipeline.schema import RosterPitcherRecord
from pipeline.storage import load_snapshot, write_snapshot
from pipeline.update import update_season
from pipeline.validation import validate_snapshot
from pipeline.views.facts import SeasonFacts

DATA, OLD = Path(sys.argv[1]), sys.argv[2]


def git(*args: str) -> str:
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout


def commit(message: str) -> None:
    git("-C", str(DATA), "add", "--all")
    git("-C", str(DATA), "commit", "-m", message)
    git("-C", str(DATA), "push", "origin", "HEAD:refs/heads/dashboard-data-v2")


async def season_ending_rosters(facts: SeasonFacts) -> dict:
    commits = [line.split() for line in git("log", "--reverse", "--format=%H %cI", OLD).splitlines()]
    rosters: dict[str, list[dict]] = {}
    result = {}
    async with MLBClient() as client:
        for team_id, name in facts.club_names.items():
            final_day = facts.last_game(team_id).game_date
            after = [sha for sha, when in commits if when[:10] > final_day]
            sha = after[0] if after else commits[-1][0]
            if sha not in rosters:
                rosters[sha] = json.loads(git("show", f"{sha}:seasons/2026/roster-pitchers.json"))["pitchers"]
            rows = {row["pitcher_id"]: RosterPitcherRecord(**row) for row in rosters[sha] if row["team_id"] == team_id}
            if not after:  # still playing when the old site stopped: use MLB's dated 40-man statuses
                payload = await client.get_json(
                    f"/teams/{team_id}/roster", params={"rosterType": "40Man", "date": final_day},
                )
                for entry in payload["roster"]:
                    pitcher_id = int(entry["person"]["id"])
                    status = {
                        "status_code": entry["status"]["code"], "status_description": entry["status"]["description"],
                    }
                    rows[pitcher_id] = (
                        replace(rows[pitcher_id], **status) if pitcher_id in rows
                        else RosterPitcherRecord(
                            team_id, name, pitcher_id, entry["person"]["fullName"], None, None, **status,
                        )
                    )
            print(name, final_day, sha[:8], len(rows), "dated 40-man" if not after else "")
            result |= {row.key: row for row in rows.values()}
    return result


def main() -> None:
    for season in (2026, 2025, 2024, 2023):
        overrides = load_role_overrides(Path("config/role_overrides.json"), season)
        summary = asyncio.run(
            update_season(
                season, DATA, force=True, overrides=overrides.overrides,
                role_reviewed_through=overrides.reviewed_through,
            )
        )
        print(json.dumps(summary.to_dict(), indent=2), flush=True)
        if season == 2026:
            snapshot = load_snapshot(DATA, season)
            snapshot.roster_pitchers = asyncio.run(season_ending_rosters(SeasonFacts(snapshot)))
            validate_snapshot(snapshot)
            write_snapshot(snapshot, summary.to_dict(), DATA)
        commit(f"Build contract v2 data for {season}")


main()
