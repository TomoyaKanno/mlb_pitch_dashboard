from __future__ import annotations

import asyncio
import os
import random
import time
from datetime import date, datetime, timedelta, timezone
from typing import Any
from collections.abc import Callable
from zoneinfo import ZoneInfo

import httpx

from .schema import (
    POSTSEASON,
    REGULAR_SEASON,
    AppearanceRecord,
    GameRecord,
    NextGameRecord,
    RosterPitcherRecord,
    SeasonDates,
)


BASE_URL = "https://statsapi.mlb.com/api/v1"

# Defaults are overridable via the environment so a deployment can dial the
# load down without a code change. Concurrency caps in-flight requests; the
# rate limit paces how fast new requests may start, regardless of how quickly
# responses come back.
DEFAULT_CONCURRENCY = int(os.getenv("MLB_CONCURRENCY", "8"))
DEFAULT_RATE_LIMIT = float(os.getenv("MLB_RATE_LIMIT", "5"))
# Every game that counts: the regular season and all four postseason rounds.
GAME_TYPES = ",".join([REGULAR_SEASON, *sorted(POSTSEASON)])
DEPTH_ROLES = {"SP": "SP", "CP": "CP", "P": "RP"}
NOT_PLAYED = {"Postponed", "Cancelled", "Suspended"}
MAX_ATTEMPTS = 4
BACKOFF_BASE = 0.5
SCHEDULE_TIME_ZONE = ZoneInfo("America/New_York")


def eastern_today(now: datetime | None = None) -> date:
    """Return the calendar date used by the dashboard's MLB schedule context."""
    current = now or datetime.now(timezone.utc)
    return current.astimezone(SCHEDULE_TIME_ZONE).date()


class RateLimiter:
    """Spaces out request *starts* by a minimum interval.

    A concurrency semaphore alone bounds how many requests are in flight but
    not how fast they are issued: with fast responses a small pool still bursts
    hundreds of requests per second. This limiter hands each caller a scheduled
    start time so starts are staggered even under full concurrency.
    """

    def __init__(self, rate_per_sec: float):
        self._min_interval = 1.0 / rate_per_sec if rate_per_sec > 0 else 0.0
        self._lock = asyncio.Lock()
        self._next_time = 0.0

    async def acquire(self) -> None:
        if self._min_interval <= 0:
            return
        async with self._lock:
            now = time.monotonic()
            scheduled = max(now, self._next_time)
            self._next_time = scheduled + self._min_interval
            wait = scheduled - now
        if wait > 0:
            await asyncio.sleep(wait)


class MLBClient:
    def __init__(self, concurrency: int | None = None, rate_per_sec: float | None = None):
        concurrency = concurrency if concurrency is not None else DEFAULT_CONCURRENCY
        rate_per_sec = rate_per_sec if rate_per_sec is not None else DEFAULT_RATE_LIMIT
        if concurrency < 1:
            raise ValueError("MLB_CONCURRENCY must be at least 1")
        if rate_per_sec < 0:
            raise ValueError("MLB_RATE_LIMIT must be zero or greater")
        self.api_calls = 0
        self._semaphore = asyncio.Semaphore(concurrency)
        self._limiter = RateLimiter(rate_per_sec)
        self._client = httpx.AsyncClient(
            base_url=BASE_URL,
            timeout=httpx.Timeout(30.0),
            headers={"User-Agent": "personal-mlb-pitch-dashboard/0.2"},
            limits=httpx.Limits(max_connections=concurrency, max_keepalive_connections=concurrency),
        )

    async def __aenter__(self) -> MLBClient:
        return self

    async def __aexit__(self, *_: object) -> None:
        await self._client.aclose()

    async def get_json(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        async with self._semaphore:
            for attempt in range(MAX_ATTEMPTS):
                await self._limiter.acquire()
                self.api_calls += 1
                try:
                    response = await self._client.get(path, params=params)
                except httpx.TransportError:
                    if attempt == MAX_ATTEMPTS - 1:
                        raise
                    await asyncio.sleep(self._retry_delay(None, attempt))
                    continue
                if response.status_code == 429 or response.status_code >= 500:
                    if attempt == MAX_ATTEMPTS - 1:
                        response.raise_for_status()
                    await asyncio.sleep(self._retry_delay(response, attempt))
                    continue
                response.raise_for_status()
                return response.json()
        raise RuntimeError("MLB request exhausted retries")

    @staticmethod
    def _retry_delay(response: httpx.Response | None, attempt: int) -> float:
        """Exponential backoff with jitter, honoring Retry-After when present.

        Jitter breaks the lock-step retry storm that a fixed delay produces when
        several concurrent requests are throttled at once. A numeric Retry-After
        (seconds) from a 429 wins when it asks for a longer wait; the HTTP-date
        form is ignored in favor of the computed backoff.
        """
        base = BACKOFF_BASE * (2**attempt)
        retry_after = response.headers.get("Retry-After") if response is not None else None
        if retry_after:
            try:
                base = max(base, float(retry_after))
            except ValueError:
                pass
        return base + random.uniform(0, base * 0.25)

    async def season_dates(self, season: int) -> SeasonDates:
        """Return MLB's official season boundaries.

        MLB revises them when postponed games are made up, so this is the
        authoritative calendar rather than a fixed guess.
        """
        payload = await self.get_json(f"/seasons/{season}", params={"sportId": 1})
        (entry,) = payload["seasons"]
        return SeasonDates(
            regular_start=entry["regularSeasonStartDate"],
            regular_end=entry["regularSeasonEndDate"],
            postseason_end=entry["postSeasonEndDate"],
        )

    async def completed_games(self, season: int) -> list[GameRecord]:
        today = eastern_today()
        end_date = today.isoformat() if season == today.year else f"{season}-11-15"
        payload = await self.get_json(
            "/schedule",
            params={
                "sportId": 1,
                "gameTypes": GAME_TYPES,
                "startDate": f"{season}-03-01",
                "endDate": end_date,
            },
        )
        games: dict[int, GameRecord] = {}
        for day in payload.get("dates", []):
            for game in day.get("games", []):
                status = game["status"]
                official_date = game.get("officialDate") or day["date"]
                if official_date > end_date:
                    continue
                if status["abstractGameState"] != "Final" or status["detailedState"] in NOT_PLAYED:
                    continue
                away, home = game["teams"]["away"], game["teams"]["home"]
                game_pk = int(game["gamePk"])
                games[game_pk] = GameRecord(
                    game_pk=game_pk,
                    game_date=official_date,
                    season=season,
                    game_type=str(game["gameType"]),
                    status=str(status["detailedState"]),
                    game_datetime=str(game["gameDate"]),
                    away_team_id=int(away["team"]["id"]),
                    away_team_name=str(away["team"]["name"]),
                    away_score=int(away["score"]),
                    home_team_id=int(home["team"]["id"]),
                    home_team_name=str(home["team"]["name"]),
                    home_score=int(home["score"]),
                )
        return sorted(
            games.values(),
            key=lambda game: (game.game_date, game.game_datetime, game.game_pk),
        )

    async def upcoming_games(self, season: int) -> list[NextGameRecord]:
        """Return each team's earliest upcoming game plus today's schedule context.

        The rest-day flag is deliberately derived from the full schedule slate,
        not only non-final games. A club that has already played, been
        postponed, or otherwise remains on today's slate must not be labeled a
        rest day in the static dashboard.
        """
        today = eastern_today()
        if season != today.year:
            return []
        schedule_date = today.isoformat()
        payload = await self.get_json(
            "/schedule",
            params={
                "sportId": 1,
                "gameTypes": GAME_TYPES,
                "startDate": schedule_date,
                "endDate": (today + timedelta(days=14)).isoformat(),
                "hydrate": "probablePitcher",
            },
        )
        slate = [
            (game.get("officialDate") or day["date"], game)
            for day in payload.get("dates", [])
            for game in day.get("games", [])
        ]
        scheduled_today = {
            int(game["teams"][side]["team"]["id"])
            for game_date, game in slate
            if game_date == schedule_date
            for side in ("away", "home")
        }
        next_games: dict[int, NextGameRecord] = {}
        for game_date, game in sorted(
            slate, key=lambda item: (item[0], item[1]["gameDate"], item[1]["gamePk"])
        ):
            status = game["status"]
            if status["abstractGameState"] == "Final" or status["detailedState"] in NOT_PLAYED:
                continue
            for side, opponent_side in (("away", "home"), ("home", "away")):
                team = game["teams"][side]["team"]
                team_id = int(team["id"])
                if team_id in next_games:
                    continue
                opponent = game["teams"][opponent_side]["team"]
                probable = game["teams"][side].get("probablePitcher") or {}
                next_games[team_id] = NextGameRecord(
                    team_id=team_id,
                    team_name=str(team["name"]),
                    game_pk=int(game["gamePk"]),
                    game_date=game_date,
                    game_type=str(game["gameType"]),
                    game_datetime=str(game["gameDate"]),
                    opponent_id=int(opponent["id"]),
                    opponent_name=str(opponent["name"]),
                    is_home=side == "home",
                    probable_pitcher_id=int(probable["id"]) if probable.get("id") else None,
                    probable_pitcher_name=probable.get("fullName") or None,
                    is_rest_day_today=team_id not in scheduled_today,
                    schedule_date=schedule_date,
                )
        return sorted(next_games.values(), key=lambda item: item.team_name)

    async def team_pitching_roster(self, team_id: int, team_name: str) -> list[RosterPitcherRecord]:
        """Return one team's pitching depth-chart order and full 40-man status.

        The 40-man roster is kept whole — position players included — so absence
        from these rows means a player left the team's 40-man scope, not that an
        active position player pitched in mop-up relief. MLB serves only the
        current depth chart, so these rows cannot be rebuilt for a past date.
        """
        depth_payload, forty_payload = await asyncio.gather(
            self.get_json(f"/teams/{team_id}/roster", params={"rosterType": "depthChart"}),
            self.get_json(f"/teams/{team_id}/roster", params={"rosterType": "40Man"}),
        )
        depth_rows = [
            row for row in depth_payload["roster"] if row["position"]["abbreviation"] in DEPTH_ROLES
        ]
        # A swingman can be listed twice; his last listing is his depth role.
        depth: dict[int, tuple[str, int]] = {
            int(row["person"]["id"]): (DEPTH_ROLES[row["position"]["abbreviation"]], order)
            for order, row in enumerate(depth_rows)
        }
        people = {int(row["person"]["id"]): row for row in depth_rows}
        # The 40-man row is the fresher status when a pitcher appears in both.
        people.update({int(row["person"]["id"]): row for row in forty_payload["roster"]})
        return [
            RosterPitcherRecord(
                team_id=team_id,
                team_name=team_name,
                pitcher_id=pitcher_id,
                pitcher_name=str(row["person"]["fullName"]),
                depth_role=depth.get(pitcher_id, (None, None))[0],
                depth_order=depth.get(pitcher_id, (None, None))[1],
                status_code=str(row["status"]["code"]),
                status_description=str(row["status"]["description"]),
            )
            for pitcher_id, row in people.items()
        ]

    async def boxscore_appearances(self, game: GameRecord) -> list[AppearanceRecord]:
        payload = await self.get_json(f"/game/{game.game_pk}/boxscore")
        appearances: list[AppearanceRecord] = []
        for side in ("away", "home"):
            team = payload["teams"][side]
            for order, pitcher_id in enumerate(team["pitchers"]):
                player = team["players"][f"ID{pitcher_id}"]
                line = player["stats"]["pitching"]
                pitches = int(line.get("numberOfPitches") or 0)
                if pitches <= 0:
                    continue
                appearances.append(
                    AppearanceRecord(
                        game_pk=game.game_pk,
                        game_date=game.game_date,
                        season=game.season,
                        team_id=int(team["team"]["id"]),
                        team_name=str(team["team"]["name"]),
                        pitcher_id=int(pitcher_id),
                        pitcher_name=str(player["person"]["fullName"]),
                        official_started=int(line.get("gamesStarted") or 0) > 0,
                        appearance_order=order,
                        pitches=pitches,
                        strikes=int(line["strikes"]),
                        outs=int(line["outs"]),
                        batters_faced=int(line["battersFaced"]),
                        hits=int(line["hits"]),
                        runs=int(line["runs"]),
                        earned_runs=int(line["earnedRuns"]),
                        walks=int(line["baseOnBalls"]),
                        strikeouts=int(line["strikeOuts"]),
                        home_runs=int(line["homeRuns"]),
                    )
                )
        return appearances


async def fetch_game_batch(
    client: MLBClient,
    games: list[GameRecord],
    on_result: Callable[[GameRecord, list[AppearanceRecord]], None],
) -> list[tuple[GameRecord, str]]:
    """Fetch boxscores concurrently, isolating per-game failures.

    A single game whose request exhausts its retries must not abort the whole
    refresh: its error is collected and the remaining games still flow through
    to ``on_result``, so the caller can classify and report whatever was
    stored. Returns ``(game, error)`` pairs for the games that could not be
    fetched. Any pending tasks are cancelled on exit to avoid orphaning work.
    """

    async def fetch_one(
        game: GameRecord,
    ) -> tuple[GameRecord, list[AppearanceRecord] | None, Exception | None]:
        try:
            return game, await client.boxscore_appearances(game), None
        except Exception as exc:  # network/HTTP/parse errors for this game only
            return game, None, exc

    failures: list[tuple[GameRecord, str]] = []
    tasks = [asyncio.create_task(fetch_one(game)) for game in games]
    try:
        for task in asyncio.as_completed(tasks):
            game, appearances, error = await task
            if appearances is None:
                failures.append((game, f"{type(error).__name__}: {error}"))
                continue
            on_result(game, appearances)
    finally:
        for task in tasks:
            if not task.done():
                task.cancel()
    return failures
