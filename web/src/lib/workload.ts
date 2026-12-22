import type {PitcherSeason, TeamSeason, TeamTrend, TrendsReport} from "../contract";

const DAY_MS = 86_400_000;
export const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;
export const dayToDate = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

export const trailing = (pitches: readonly number[], days: number) => (
  pitches.slice(-days).reduce((total, value) => total + value, 0)
);

/**
 * Percent of heat color for a workload, against the level that counts as heavy.
 * The ramp skips the mid-tones between the light and solid ends, because
 * neither dark nor light text is legible on them.
 */
export function heatShare(pitches: number, heavy: number): number {
  if (pitches < heavy) return Math.round(12 + (pitches / heavy) * 43);
  return Math.round(90 + Math.min(1, (pitches - heavy) / (heavy * 0.6)) * 10);
}

// --- Team season framings ----------------------------------------------------

export type Framing = "total" | "sp" | "rp" | "share" | "adjustment";
export type Basis = "adjusted" | "official";

export function framingValue(team: TeamSeason, framing: Framing, basis: Basis, perGame: boolean): number {
  const relief = team[`${basis}_rp`];
  if (framing === "share") return relief / team.total;
  const value = {
    total: team.total, sp: team[`${basis}_sp`], rp: relief, adjustment: team.adjusted_sp - team.official_sp,
  }[framing];
  return perGame ? value / team.games : value;
}

export const mean = (values: readonly number[]) => (
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
);

/**
 * Bar growing from the track's midpoint toward the side the value falls on.
 * Teams sit within a few percent of each other, so bars drawn from zero would
 * all look the same length.
 */
export function deviationBar(deviation: number, largest: number): {left: number; width: number} {
  const width = largest > 0 ? (Math.abs(deviation) / largest) * 50 : 0;
  return {left: deviation < 0 ? 50 - width : 50, width};
}

// --- Trends ------------------------------------------------------------------

export type TrendMetric = "total" | "sp" | "rp" | "share";
export interface Point {
  x: number;
  y: number;
}
export const TREND_DAYS = 14;

/**
 * Trailing 14-day rate: pitches per team-game, or bullpen share of pitches.
 * Points start once a full window exists, so early noise is not a trend.
 */
export function trendSeries(
  report: TrendsReport, teams: readonly TeamTrend[], metric: TrendMetric, basis: Basis,
): Point[] {
  const days = report.dates.map(dayNumber);
  const daily = report.dates.map((_, index) => {
    let games = 0, total = 0, sp = 0;
    for (const team of teams) {
      games += team.games[index]!;
      total += team.total[index]!;
      sp += team[`${basis}_sp`][index]!;
    }
    const value = metric === "total" ? total : metric === "sp" ? sp : total - sp;
    return {games, value, weight: metric === "share" ? total : games};
  });

  const points: Point[] = [];
  let start = 0, value = 0, weight = 0;
  daily.forEach((day, index) => {
    value += day.value;
    weight += day.weight;
    while (days[start]! <= days[index]! - TREND_DAYS) {
      value -= daily[start]!.value;
      weight -= daily[start]!.weight;
      start += 1;
    }
    if (day.games && days[index]! - days[0]! >= TREND_DAYS - 1) points.push({x: days[index]!, y: value / weight});
  });
  return points;
}

/** Round ticks spanning a range that need not start at zero. */
export function rangeTicks(min: number, max: number, count = 3): number[] {
  const rough = (max - min || Math.abs(max) || 1) / count;
  const exponent = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((factor) => factor * exponent).find((value) => value >= rough * 0.999)!;
  const first = Math.floor(min / step + 1e-9);
  const last = Math.ceil(max / step - 1e-9);
  return Array.from({length: last - first + 1}, (_, index) => Number(((first + index) * step).toPrecision(12)));
}

// --- Pitcher seasons -----------------------------------------------------------

/** Cumulative pitches as steps: flat between outings, vertical on them. */
export function seasonCurve(season: PitcherSeason): Point[] {
  const points: Point[] = [{x: 0, y: 0}];
  let total = 0;
  season.days.forEach((day, index) => {
    points.push({x: day, y: total});
    total += season.pitches[index]!;
    points.push({x: day, y: total});
  });
  points.push({x: season.season_days, y: total});
  return points;
}

export function pitchesByDay(season: PitcherSeason, day: number): number {
  return season.days.reduce((sum, played, index) => (played <= day ? sum + season.pitches[index]! : sum), 0);
}

export interface BandPoint {
  x: number;
  low: number;
  high: number;
}

/** Range across several seasons' curves, stepping where any of them steps. */
export function seasonBand(seasons: readonly PitcherSeason[], lastDay: number): BandPoint[] {
  const days = [...new Set([0, lastDay, ...seasons.flatMap((season) => season.days)])].sort((a, b) => a - b);
  return days.flatMap((day) => [day - 1, day].map((through) => {
    const totals = seasons.map((season) => pitchesByDay(season, through));
    return {x: day, low: Math.min(...totals), high: Math.max(...totals)};
  }));
}

// --- Clock -------------------------------------------------------------------

export const GAME_LENGTH_HOURS = 4;

/** Schedule-based guess for a game that may have started since the last refresh. */
export function gameClock(datetime: string, nowMs: number): "upcoming" | "live" | "over" {
  const elapsed = nowMs - Date.parse(datetime);
  if (elapsed < 0) return "upcoming";
  return elapsed < GAME_LENGTH_HOURS * 3_600_000 ? "live" : "over";
}

const STALE_AFTER_HOURS = 36;

/** Whole days since the last refresh, once it is overdue during the season; otherwise 0. */
export function overdueDays(generatedAt: string, seasonEnd: string, nowMs: number): number {
  if (dayNumber(dayToDate(nowMs / DAY_MS)) > dayNumber(seasonEnd) + 1) return 0;
  const hours = (nowMs - Date.parse(generatedAt)) / 3_600_000;
  return hours > STALE_AFTER_HOURS ? Math.floor(hours / 24) : 0;
}
