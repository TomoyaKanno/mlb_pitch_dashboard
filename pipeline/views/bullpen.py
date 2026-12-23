from __future__ import annotations

from collections import defaultdict
from typing import Any

from ..contract import BullpenArm, BullpenBoard, BullpenLoad, BullpensReport, Glance, LeagueRank, UpcomingGame
from ..schema import RosterPitcherRecord
from .facts import SeasonFacts

BOARD_DAYS = 14
RANK_DAYS = 3
RELIEF_ROLES = {"RP", "CP"}
STATUS_BADGES = {
    "D7": "IL", "D10": "IL", "D15": "IL", "D60": "IL", "RM": "Minors", "40M": "Inactive",
    "BRV": "Leave", "FME": "Leave", "PL": "Leave", "RST": "Restricted", "DES": "DFA",
}


def _badge(
    facts: SeasonFacts, team_id: int, pitcher_id: int, roster: RosterPitcherRecord | None,
) -> tuple[str, str] | tuple[None, None]:
    """Compact availability badge and description, or nothing for an active arm."""
    if roster is not None:
        if roster.status_code == "A":
            return None, None
        return STATUS_BADGES.get(roster.status_code, roster.status_code), roster.status_description
    if team_id not in facts.roster_by_team:  # historical seasons persist no rosters
        return None, None
    elsewhere = facts.roster_by_pitcher.get(pitcher_id)
    return "Gone", (
        f"Now in the {elsewhere.team_name} organization"
        if elsewhere is not None
        else "Not on the team's 40-man roster at the latest refresh"
    )


def bullpen_board(facts: SeasonFacts, team_id: int) -> BullpenBoard:
    """Fourteen days of pitch counts for everyone a team used in relief.

    Every pitch a listed arm threw for the team counts, including official
    starts, which ``start_days`` marks. Inclusion, grouping, and badge rules are
    specified in docs/data-contract.md.
    """
    dates = facts.window(team_id, BOARD_DAYS)
    index = {day: position for position, day in enumerate(dates)}
    pitches: dict[int, list[int]] = defaultdict(lambda: [0] * BOARD_DAYS)
    start_days: dict[int, set[int]] = defaultdict(set)
    listed: set[int] = set()
    games: dict[str, set[int]] = {day: set() for day in dates}
    for row in reversed(facts.by_team[team_id]):
        if row.game_date < dates[0]:
            break
        games[row.game_date].add(row.game_pk)
        pitches[row.pitcher_id][index[row.game_date]] += row.pitches
        if row.official_started:
            start_days[row.pitcher_id].add(index[row.game_date])
        if not row.official_started or row.adjusted_role == "RP":
            listed.add(row.pitcher_id)

    roster = facts.roster_by_team.get(team_id, {})
    relievers = {row.pitcher_id for row in roster.values() if row.depth_role in RELIEF_ROLES}
    arms: list[BullpenArm] = []
    for pitcher_id in listed | relievers:
        badge, description = _badge(facts, team_id, pitcher_id, roster.get(pitcher_id))
        # Unavailable arms stay visible only for the work they did in the window.
        if badge is not None and pitcher_id not in listed:
            continue
        on_depth_chart = pitcher_id in relievers or not roster
        arms.append(
            BullpenArm(
                pitcher_id=pitcher_id,
                name=(
                    roster[pitcher_id].pitcher_name if pitcher_id in roster else facts.pitcher_name(pitcher_id)
                ),
                group="unavailable" if badge else "active" if on_depth_chart else "other",
                closer=pitcher_id in roster and roster[pitcher_id].depth_role == "CP",
                pitches=pitches[pitcher_id],
                start_days=sorted(start_days[pitcher_id]),
                badge=badge,
                badge_description=description,
            )
        )

    group_order = {"active": 0, "other": 1, "unavailable": 2}

    def freshness_last(arm: BullpenArm) -> tuple[Any, ...]:
        # Within a group, the latest work comes first: last day, then 3, 5, 14 days.
        loads = [-sum(arm.pitches[-days:]) for days in (1, 3, 5, BOARD_DAYS)]
        return (group_order[arm.group], *loads, arm.name, arm.pitcher_id)

    arms.sort(key=freshness_last)
    return BullpenBoard(
        dates=dates, games=[len(games[day]) for day in dates], glance=_glance(arms), arms=arms,
    )


def _glance(arms: list[BullpenArm]) -> Glance:
    active = [arm for arm in arms if arm.group == "active"]
    return Glance(
        last_day=[arm.name for arm in active if arm.pitches[-1]],
        back_to_back=[arm.name for arm in active if all(arm.pitches[-2:])],
        idle=[arm.name for arm in active if not any(arm.pitches[-3:])],
    )


def bullpens_report(facts: SeasonFacts, boards: dict[int, BullpenBoard]) -> BullpensReport:
    """Every bullpen's daily relief pitches, using adjusted roles."""
    teams: list[BullpenLoad] = []
    for team_id, board in boards.items():
        index = {day: position for position, day in enumerate(board.dates)}
        pitches = [0] * BOARD_DAYS
        for row in facts.by_team[team_id]:
            if row.game_date in index and row.adjusted_role == "RP":
                pitches[index[row.game_date]] += row.pitches
        upcoming = facts.next_game(team_id)
        teams.append(
            BullpenLoad(
                team_id=team_id,
                as_of_date=facts.as_of_date(team_id),
                dates=board.dates,
                games=board.games,
                pitches=pitches,
                glance=board.glance,
                next_game=UpcomingGame(
                    game_pk=upcoming.game_pk,
                    date=upcoming.game_date,
                    datetime=upcoming.game_datetime,
                    opponent_id=upcoming.opponent_id,
                    is_home=upcoming.is_home,
                ) if upcoming else None,
            )
        )
    return BullpensReport(teams=teams)


def bullpen_ranks(report: BullpensReport) -> dict[int, LeagueRank]:
    """Where each playing team's last three days of relief stand in the league."""
    loads = {team.team_id: sum(team.pitches[-RANK_DAYS:]) for team in report.teams if team.next_game}
    return {
        team_id: LeagueRank(
            pitches=load,
            teams=len(loads),
            more=sum(other > load for other in loads.values()),
            fewer=sum(other < load for other in loads.values()),
        )
        for team_id, load in loads.items()
    }
