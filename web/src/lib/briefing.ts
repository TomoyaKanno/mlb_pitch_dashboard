import type {LeagueRank, TeamReport} from "../contract";
import {fullDate, integer, inWords, ordinal, weekday} from "./format";

/** A sentence in parts, so the page can link the people in it. */
export type Piece = string | {person: string};

const MOST_NAMES = 6;

function people(names: readonly string[], noun = "relievers"): Piece[] {
  if (names.length > MOST_NAMES) return [`${inWords(names.length)[0]!.toUpperCase()}${inWords(names.length).slice(1)} ${noun}`];
  return names.flatMap((person, index) => (
    index === 0 ? [{person}] : [index === names.length - 1 ? " and " : ", ", {person}]
  ));
}

const does = (names: readonly string[], one: string, many: string) => (names.length === 1 ? one : many);

/** Position of a value among others, largest first; equal values share the better one. */
export const rankIn = (values: readonly number[], value: number) => 1 + values.filter((other) => other > value).length;

/** A bullpen's place in the league, counted from the bottom only when that is clearly nearer. */
export function standing({teams, more, fewer}: Omit<LeagueRank, "pitches">): string {
  const among = teams === 30 ? "in baseball" : `of the ${inWords(teams)} teams still playing`;
  const top = more < teams * 0.6;
  const place = top ? more : fewer;
  const tied = teams - more - fewer > 1;
  return `${tied ? "tied for " : ""}${place ? "" : "the "}${place ? `${ordinal(place + 1)} ` : ""}${top ? "most" : "fewest"} ${among}`;
}

/**
 * The bullpen's state in a few sentences. It says who pitched and who has not,
 * never who is tired or available.
 */
export function bullpenBriefing(report: TeamReport, nickname: string): Piece[] {
  const {dates, games, glance, arms} = report.bullpen;
  const day = weekday(dates.at(-1)!);
  const active = arms.filter((arm) => arm.group === "active").length;
  const pieces: Piece[] = [];

  if (!report.next_game) {
    pieces.push(`Their season ended ${fullDate(dates.at(-1)!)}. `);
    if (glance.last_day.length) pieces.push(...people(glance.last_day), " pitched in relief that day.");
    return pieces;
  }

  if (!games.at(-1)) pieces.push(`The ${nickname} were off ${day}.`);
  else if (glance.last_day.length) pieces.push(...people(glance.last_day), ` pitched in relief ${day}.`);
  else pieces.push(`No active reliever pitched ${day}.`);

  if (glance.back_to_back.length) {
    pieces.push(" ", ...people(glance.back_to_back), ` ${does(glance.back_to_back, "has", "have")} pitched two days in a row.`);
  }
  if (glance.idle.length === active) pieces.push(" No active reliever has pitched in three days.");
  else if (glance.idle.length) {
    pieces.push(" ", ...people(glance.idle), ` ${does(glance.idle, "hasn't", "haven't")} pitched in three days.`);
  }

  const rank = report.bullpen_rank;
  if (rank?.pitches) {
    pieces.push(` The bullpen has thrown ${integer.format(rank.pitches)} pitches in three days, ${standing(rank)}.`);
  }
  return pieces;
}
