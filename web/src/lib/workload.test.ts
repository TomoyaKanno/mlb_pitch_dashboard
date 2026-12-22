import {describe, expect, it} from "vitest";
import type {PitcherSeason, TeamSeason, TeamTrend} from "../contract";
import {
  dayNumber, deviationBar, framingValue, gameClock, heatShare, overdueDays, pitchesByDay, rangeTicks,
  seasonBand, seasonCurve, trailing, trendSeries,
} from "./workload";

const team: TeamSeason = {
  team_id: 119, games: 100, wins: 60, losses: 40, total: 15_000, official_sp: 8_400, official_rp: 6_600,
  adjusted_sp: 8_900, adjusted_rp: 6_100, bulk_to_sp: 600, opener_to_rp: 100,
};

describe("season framings", () => {
  it("reads each framing on the chosen role basis", () => {
    expect(framingValue(team, "total", "adjusted", false)).toBe(15_000);
    expect(framingValue(team, "sp", "official", false)).toBe(8_400);
    expect(framingValue(team, "rp", "adjusted", true)).toBe(61);
    expect(framingValue(team, "adjustment", "official", false)).toBe(500);
  });

  it("never divides a share by games", () => {
    expect(framingValue(team, "share", "official", true)).toBeCloseTo(0.44);
  });

  it("draws bars outward from the midpoint", () => {
    expect(deviationBar(500, 1_000)).toEqual({left: 50, width: 25});
    expect(deviationBar(-1_000, 1_000)).toEqual({left: 0, width: 50});
    expect(deviationBar(0, 0)).toEqual({left: 50, width: 0});
  });
});

describe("heat ramp", () => {
  it("rises with work and skips the illegible mid-range", () => {
    expect(heatShare(1, 25)).toBeLessThan(heatShare(24, 25));
    expect(heatShare(24, 25)).toBeLessThanOrEqual(55);
    expect(heatShare(25, 25)).toBe(90);
    expect(heatShare(95, 25)).toBe(100);
  });
});

describe("trends", () => {
  const dates = ["2026-04-01", "2026-04-02", "2026-04-14", "2026-04-15"];
  const row = (team_id: number, games: number[], relief: number[]): TeamTrend => ({
    team_id, games, total: relief.map((value, index) => value + 100 * games[index]!),
    official_sp: games.map((count) => 100 * count), adjusted_sp: games.map((count) => 100 * count),
  });
  const a = row(1, [1, 1, 2, 1], [90, 30, 90, 60]);
  const b = row(2, [1, 0, 1, 0], [50, 0, 10, 0]);
  const report = {dates, teams: [a, b]};

  it("averages a full trailing window per game", () => {
    // April 14 is the first full window; April 1 leaves it on April 15.
    expect(trendSeries(report, [a], "rp", "official")).toEqual([
      {x: dayNumber("2026-04-14"), y: 210 / 4}, {x: dayNumber("2026-04-15"), y: 180 / 4},
    ]);
    expect(trendSeries(report, [a], "share", "official")[0]!.y).toBeCloseTo(210 / 610);
  });

  it("pools every club for the league line and skips a club's idle days", () => {
    expect(trendSeries(report, [a, b], "rp", "official")[0]!.y).toBe(270 / 6);
    expect(trendSeries(report, [b], "rp", "official")).toHaveLength(1);
  });

  it("chooses round ticks for ranges that do not start at zero", () => {
    expect(rangeTicks(48, 71)).toEqual([40, 50, 60, 70, 80]);
    expect(rangeTicks(0, 3_000)).toEqual([0, 1_000, 2_000, 3_000]);
    expect(rangeTicks(0.36, 0.44)).toEqual([0.35, 0.4, 0.45]);
  });
});

describe("pitcher seasons", () => {
  const season = (days: number[], pitches: number[], season_days = 20): PitcherSeason => ({
    season: 2026, season_days, total: 0, days, pitches,
  });

  it("steps on outing days and stays flat to the end of the season", () => {
    expect(seasonCurve(season([5], [90]))).toEqual([
      {x: 0, y: 0}, {x: 5, y: 0}, {x: 5, y: 90}, {x: 20, y: 90},
    ]);
    expect(pitchesByDay(season([5, 10], [90, 80]), 9)).toBe(90);
  });

  it("covers the range of prior seasons without ramping before a pitch is thrown", () => {
    const band = seasonBand([season([5], [90]), season([], [])], 20);
    expect(band.filter((point) => point.x === 5)).toEqual([{x: 5, low: 0, high: 0}, {x: 5, low: 0, high: 90}]);
  });
});

describe("clock", () => {
  const start = "2026-07-31T20:00:00Z";
  const at = (hours: number) => Date.parse(start) + hours * 3_600_000;

  it("guesses whether a scheduled game has started or finished", () => {
    expect([gameClock(start, at(-1)), gameClock(start, at(0)), gameClock(start, at(4))])
      .toEqual(["upcoming", "live", "over"]);
  });

  it("reports an overdue refresh only while the season is on", () => {
    expect(overdueDays(start, "2026-10-28", at(30))).toBe(0);
    expect(overdueDays(start, "2026-10-28", at(50))).toBe(2);
    expect(overdueDays("2026-10-29T09:17:00Z", "2026-10-28", Date.parse("2026-12-22T00:00:00Z"))).toBe(0);
  });
});

it("sums the last days of a window", () => {
  expect(trailing([3, 0, 11, 5], 3)).toBe(16);
});
