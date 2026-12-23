from __future__ import annotations

from pipeline.schema import GameRecord
from pipeline.views.bullpen import bullpen_board, bullpen_ranks, bullpens_report
from pipeline.views.facts import SeasonFacts
from pipeline.views.pitchers import SeasonCurves, pitcher_report, pitchers_report
from pipeline.views.reviews import reviews_report
from pipeline.views.season import season_report, trends_report
from pipeline.views.team import starter, team_report
from tests.factories import AWAY, HOME, appearance, game, next_game, roster, snapshot


def facts_for(outings: list[tuple], **context) -> SeasonFacts:
    """Build facts from ``(game, team_id, pitcher_id, pitches[, changes])`` rows."""
    rows = [appearance(of, team, pid, pitches, **(extra[0] if extra else {})) for of, team, pid, pitches, *extra in outings]
    games: dict[int, GameRecord] = {of.game_pk: of for of, *_ in outings}
    return SeasonFacts(snapshot(list(games.values()), rows, **context))


START = {"started": True}


# --- bullpen board -----------------------------------------------------------


def test_window_ends_yesterday_so_an_off_day_counts_as_rest() -> None:
    facts = facts_for(
        [(game(1, "2026-07-18"), AWAY, 5, 20)],
        next_games=[next_game(AWAY, "2026-07-20", schedule_date="2026-07-20")],
    )
    board = bullpen_board(facts, AWAY)

    assert facts.as_of_date(AWAY) == "2026-07-20"
    assert (board.dates[0], board.dates[-1]) == ("2026-07-06", "2026-07-19")
    assert board.arms[0].pitches == [0] * 12 + [20, 0]


def test_window_keeps_a_game_already_completed_on_the_as_of_date() -> None:
    facts = facts_for(
        [(game(1, "2026-07-20"), AWAY, 5, 20)],
        next_games=[next_game(AWAY, "2026-07-21", schedule_date="2026-07-20")],
    )
    assert bullpen_board(facts, AWAY).dates[-1] == "2026-07-20"


def test_board_counts_every_pitch_by_relief_arms_and_marks_starts() -> None:
    """An opener's start is recent work; a rotation starter stays unlisted."""
    first, day, night = (
        game(1, "2026-07-19"),
        game(2, "2026-07-20", game_datetime="2026-07-20T17:10:00Z"),
        game(3, "2026-07-20"),
    )
    facts = facts_for([
        (first, AWAY, 7, 95, START),
        (first, AWAY, 5, 25),
        (day, AWAY, 6, 21, START | {"adjusted_role": "RP"}),
        (day, AWAY, 8, 12),
        (night, AWAY, 5, 40, START),
        (night, AWAY, 8, 18),
    ])
    arms = {arm.pitcher_id: arm for arm in bullpen_board(facts, AWAY).arms}

    assert set(arms) == {5, 6, 8}
    assert (arms[5].pitches[-2:], arms[5].start_days) == ([25, 40], [13])
    assert (arms[6].pitches[-1], arms[6].start_days) == (21, [13])
    assert arms[8].pitches[-1] == 30  # doubleheader


def test_board_groups_arms_by_availability_and_sorts_by_recent_work() -> None:
    old, recent, last = game(1, "2026-07-12"), game(2, "2026-07-18"), game(3, "2026-07-20")
    facts = facts_for(
        [
            (last, AWAY, 1, 10), (last, AWAY, 2, 18, {"order": 2}), (recent, AWAY, 3, 50), (old, AWAY, 4, 40),
            (last, AWAY, 5, 35, {"order": 3}), (last, AWAY, 6, 9, {"order": 4}), (last, AWAY, 7, 53, {"order": 5}),
            (last, AWAY, 8, 14, {"order": 6}),
        ],
        rosters=[
            *(roster(AWAY, pid, "RP", pid) for pid in (1, 2, 3)),
            roster(AWAY, 4, "CP", 4),
            roster(AWAY, 5, "RP", 5, status="D15"),
            roster(AWAY, 6, None),  # an active catcher pressed into mop-up relief
            roster(HOME, 7, None),
            roster(AWAY, 9, "RP", 9),
            roster(AWAY, 10, "RP", 10, status="D60"),
        ],
    )
    board = bullpen_board(facts, AWAY)

    assert [(arm.pitcher_id, arm.group, arm.badge) for arm in board.arms] == [
        (2, "active", None), (1, "active", None), (3, "active", None), (4, "active", None), (9, "active", None),
        (6, "other", None),
        (7, "unavailable", "Gone"), (5, "unavailable", "IL"), (8, "unavailable", "Gone"),
    ]
    by_id = {arm.pitcher_id: arm for arm in board.arms}
    assert by_id[4].closer
    assert by_id[7].badge_description == f"Now in the Club {HOME} organization"
    assert by_id[8].badge_description == "Not on the team's 40-man roster at the latest refresh"


def test_board_without_a_persisted_roster_carries_no_badges() -> None:
    arm, = bullpen_board(facts_for([(game(1, "2025-07-20"), AWAY, 5, 20)]), AWAY).arms
    assert (arm.group, arm.badge) == ("active", None)


def test_glance_names_active_relievers_by_recent_use() -> None:
    two_ago, yesterday = game(1, "2026-07-19"), game(2, "2026-07-20")
    facts = facts_for(
        [(two_ago, AWAY, 1, 12), (yesterday, AWAY, 1, 9), (yesterday, AWAY, 2, 15, {"order": 2}),
         (yesterday, AWAY, 4, 30, {"order": 3})],
        rosters=[roster(AWAY, 1, "RP", 0), roster(AWAY, 2, "RP", 1), roster(AWAY, 3, "RP", 2),
                 roster(AWAY, 4, "RP", 3, status="RM")],
    )
    board = bullpen_board(facts, AWAY)

    assert board.glance.last_day == ["Pitcher 2", "Pitcher 1"]
    assert board.glance.back_to_back == ["Pitcher 1"]
    assert board.glance.idle == ["Pitcher 3"]
    load, = bullpens_report(facts, {AWAY: board}).teams
    assert (load.pitches[-2:], load.glance) == ([12, 54], board.glance)


def test_board_counts_games_so_off_days_and_doubleheaders_show() -> None:
    day, night = game(2, "2026-07-20", game_datetime="2026-07-20T17:10:00Z"), game(3, "2026-07-20")
    facts = facts_for([(game(1, "2026-07-18"), AWAY, 5, 20), (day, AWAY, 5, 20), (night, AWAY, 6, 20)])
    assert bullpen_board(facts, AWAY).games[-3:] == [1, 0, 2]


def test_bullpens_with_a_game_ahead_are_ranked_from_most_worked() -> None:
    played = game(1, "2026-07-20")
    facts = facts_for(
        [(played, AWAY, 1, 30), (played, HOME, 2, 45)],
        next_games=[next_game(team, "2026-07-21", schedule_date="2026-07-21") for team in (AWAY, HOME)],
    )
    boards = {team: bullpen_board(facts, team) for team in (AWAY, HOME)}
    ranks = bullpen_ranks(bullpens_report(facts, boards))
    assert [(row.pitches, row.teams, row.more, row.fewer) for row in (ranks[AWAY], ranks[HOME])] == [(30, 2, 1, 0), (45, 2, 0, 1)]
    report = team_report(facts, AWAY, boards[AWAY], ranks)
    assert (report.bullpen_rank, report.opponent_bullpen_rank) == (ranks[AWAY], ranks[HOME])

    finished = facts_for([(played, AWAY, 1, 30)])
    assert bullpen_ranks(bullpens_report(finished, {AWAY: bullpen_board(finished, AWAY)})) == {}


# --- team report -------------------------------------------------------------


def test_last_game_follows_the_scheduled_start_not_the_game_id() -> None:
    day = game(900, "2026-07-20", game_datetime="2026-07-20T17:10:00Z")
    night = game(800, "2026-07-20", game_datetime="2026-07-20T23:10:00Z", away_score=4, home_score=3)
    facts = facts_for([(day, AWAY, 1, 80, START), (night, AWAY, 2, 90, START), (night, AWAY, 3, 12)])
    report = team_report(facts, AWAY, bullpen_board(facts, AWAY), {})

    assert report.last_game.game_pk == 800
    assert (report.last_game.away.score, report.last_game.home.score) == (4, 3)
    assert [(row.pitcher_id, row.started) for row in report.last_game.pitchers] == [(2, True), (3, False)]
    assert (report.wins, report.losses) == (1, 1)


def test_record_and_staff_totals_exclude_the_postseason() -> None:
    regular, playoff = game(1, "2026-09-27"), game(2, "2026-10-01", game_type="F")
    facts = facts_for([(regular, HOME, 1, 90, START), (playoff, HOME, 1, 70, START)])
    report = team_report(facts, HOME, bullpen_board(facts, HOME), {})

    assert (report.wins, report.losses) == (1, 0)
    assert [(row.pitches, row.games) for row in report.staff] == [(90, 1)]
    assert report.last_game.game_type == "F"
    assert report.last_game.pitchers[0].era == 9.0  # one earned run in three outs, regular season only


def test_starter_rest_counts_off_days_and_reports_relief_since_the_start() -> None:
    facts = facts_for([
        (game(1, "2026-07-10"), HOME, 1, 88, START),
        (game(2, "2026-07-15"), AWAY, 1, 95, START),
        (game(3, "2026-07-18"), AWAY, 1, 17),
    ])
    row = starter(facts, 1, "Traded Starter", "2026-07-20")

    assert row.days_rest == 4
    assert [(start.pitches, start.opponent_id) for start in row.recent_starts] == [(95, HOME), (88, AWAY)]
    assert (row.relief_since_start, row.relief_pitches_since_start) == ("2026-07-18", 17)
    debut = starter(facts, 404, "Debut", "2026-07-20")
    assert (debut.days_rest, debut.recent_starts, debut.relief_since_start) == (None, [], None)


def test_next_game_carries_both_probable_starters() -> None:
    played = game(1, "2026-07-15")
    probable = {"probable_pitcher_id": 1, "probable_pitcher_name": "Ours"}
    theirs = {"probable_pitcher_id": 2, "probable_pitcher_name": "Theirs"}
    facts = facts_for(
        [(played, AWAY, 1, 90, START), (played, HOME, 2, 85, START)],
        next_games=[
            next_game(AWAY, "2026-07-21", schedule_date="2026-07-20", **probable),
            next_game(HOME, "2026-07-21", schedule_date="2026-07-20", **theirs),
        ],
    )
    upcoming = team_report(facts, AWAY, bullpen_board(facts, AWAY), {}).next_game

    assert (upcoming.probable.name, upcoming.probable.days_rest) == ("Ours", 5)
    assert upcoming.opponent_probable.name == "Theirs"
    assert upcoming.is_rest_day


def test_rotation_shows_every_day_worked_even_for_an_earlier_club() -> None:
    """A starter traded this week still did that work, and relief days carry no peg."""
    facts = facts_for(
        [
            (game(1, "2026-07-08"), HOME, 1, 91, START),
            (game(2, "2026-07-14"), AWAY, 1, 100, START),
            (game(3, "2026-07-18"), AWAY, 1, 12),
            (game(3, "2026-07-18"), AWAY, 2, 80, START),
        ],
        next_games=[next_game(AWAY, "2026-07-20", schedule_date="2026-07-20")],
        rosters=[roster(AWAY, 2, "SP", 0), roster(AWAY, 1, "SP", 1), roster(AWAY, 3, "SP", 2), roster(AWAY, 4, "RP", 0)],
    )
    board = bullpen_board(facts, AWAY)
    second, first, waiting = team_report(facts, AWAY, board, {}).rotation

    assert [arm.pitcher_id for arm in (second, first, waiting)] == [2, 1, 3]
    assert {board.dates[day]: count for day, count in enumerate(first.pitches) if count} == {
        "2026-07-08": 91, "2026-07-14": 100, "2026-07-18": 12,
    }
    assert [board.dates[day] for day in first.start_days] == ["2026-07-08", "2026-07-14"]
    assert (first.days_rest, waiting.days_rest, sum(waiting.pitches)) == (5, None, 0)


# --- season ------------------------------------------------------------------


def test_season_roles_balance_and_trends_sum_to_the_season_row() -> None:
    opener_game, plain = game(1, "2026-07-19"), game(2, "2026-07-20")
    facts = facts_for([
        (opener_game, AWAY, 1, 20, START | {"adjusted_role": "RP"}),
        (opener_game, AWAY, 2, 75, {"adjusted_role": "SP"}),
        (plain, AWAY, 3, 90, START), (plain, AWAY, 4, 15),
        (game(3, "2026-10-02", game_type="F"), AWAY, 3, 99, START),
    ])
    team, = season_report(facts).teams
    trend, = trends_report(facts).teams

    assert (team.games, team.total) == (2, 200)
    assert (team.official_sp, team.official_rp) == (110, 90)
    assert (team.adjusted_sp, team.adjusted_rp) == (165, 35)
    assert (team.bulk_to_sp, team.opener_to_rp) == (75, 20)
    assert trends_report(facts).dates == ["2026-07-19", "2026-07-20"]
    assert (trend.games, trend.total) == ([1, 1], [95, 105])
    assert (sum(trend.official_sp), sum(trend.adjusted_sp)) == (team.official_sp, team.adjusted_sp)


def test_complete_games_survive_a_doubleheader_with_a_bullpen_game() -> None:
    complete, bullpen_game = game(10, "2026-07-20"), game(11, "2026-07-20")
    facts = facts_for([
        (complete, AWAY, 1, 104, START), (bullpen_game, AWAY, 2, 30, START), (bullpen_game, AWAY, 3, 60),
    ])
    assert [(row.game_pk, row.pitches) for row in season_report(facts).complete_games] == [(10, 104)]


# --- pitchers ----------------------------------------------------------------


def test_pitcher_rows_follow_trades_and_keep_the_postseason_apart() -> None:
    facts = facts_for(
        [
            (game(1, "2026-04-01"), HOME, 1, 80, START), (game(2, "2026-08-01"), AWAY, 1, 25),
            (game(3, "2026-10-02", game_type="F"), AWAY, 1, 30),
        ],
        rosters=[roster(AWAY, 1, "RP", pitcher_name="Current Name")],
    )
    row, = pitchers_report(facts).pitchers

    assert (row.name, row.team_id) == ("Current Name", AWAY)
    assert (row.pitches, row.games, row.starts, row.outs) == (105, 2, 1, 6)
    assert (row.adjusted_sp, row.adjusted_rp, row.postseason_pitches) == (80, 25, 30)
    assert row.last_date == "2026-10-02"


def test_pitcher_history_aligns_seasons_by_day_and_keeps_empty_ones() -> None:
    opening = game(1, "2026-03-26")
    current = facts_for([(opening, HOME, 9, 70, START), (game(2, "2026-04-05"), AWAY, 1, 60, START)])
    last_year = facts_for(
        [(game(3, "2025-03-27", season=2025), AWAY, 9, 50, START), (game(4, "2025-04-06", season=2025), AWAY, 1, 40)],
        season=2025,
    )
    curves = [SeasonCurves(last_year), SeasonCurves(current)]

    report = pitcher_report(current, curves, 1)
    assert [(row.season, row.days, row.pitches, row.season_days) for row in report.seasons] == [
        (2025, [10], [40], 10), (2026, [10], [60], 10),
    ]
    assert [(row.date, row.started, row.is_home) for row in report.outings] == [("2026-04-05", True, False)]
    assert pitcher_report(current, [SeasonCurves(last_year)], 9).seasons[0].total == 50


# --- reviews -----------------------------------------------------------------


def test_reviews_separate_decisions_from_flags_dated_after_the_review() -> None:
    flag = {"needs_review": True, "classification_reason": "long relief outing without MLB starter evidence"}
    before, after = game(1, "2026-08-08"), game(2, "2026-08-09")
    facts = facts_for([
        (before, AWAY, 1, 20, START | {"adjusted_role": "RP", "classification_reason": "relief-dominant opener"}),
        (before, AWAY, 2, 60, flag),
        (after, AWAY, 3, 30, START),
        (after, AWAY, 4, 70, flag),
        (after, AWAY, 5, 48, {"order": 2, "adjusted_role": "SP", "classification_reason": "manual override"}),
    ])
    report = reviews_report(facts, {"2:5": {"role": "SP", "reason": "Planned bulk."}}, "2026-08-08")

    assert report.automatic_openers == 1
    assert [(row.pitcher_id, row.reason) for row in report.decisions] == [(5, "Planned bulk.")]
    assert [row.pitcher_id for row in report.pending] == [4]
    assert [use.pitches for use in report.pending[0].staff] == [30, 70, 48]
    assert len(reviews_report(facts, {}, None).pending) == 2
