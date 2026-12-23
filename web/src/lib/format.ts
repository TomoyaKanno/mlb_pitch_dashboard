import type {GameType, Line} from "../contract";

export const integer = new Intl.NumberFormat("en-US");
const oneDecimal = new Intl.NumberFormat("en-US", {minimumFractionDigits: 1, maximumFractionDigits: 1});
export const decimal = (value: number) => oneDecimal.format(value);
export const percent = (share: number) => `${oneDecimal.format(share * 100)}%`;

/** A difference with its sign, unless it rounds to nothing. */
export function signed(value: number, format: (value: number) => string): string {
  const size = format(Math.abs(value));
  return size === format(0) ? size : `${value > 0 ? "+" : "−"}${size}`;
}

/** Calendar dates in the data have no time zone, so they are read and shown as UTC. */
const calendar = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", {...options, timeZone: "UTC"});
  return (date: string) => formatter.format(new Date(`${date}T00:00:00Z`));
};
export const shortDate = calendar({month: "short", day: "numeric"});
export const monthName = calendar({month: "long"});
export const shortMonth = calendar({month: "short"});
export const weekday = calendar({weekday: "long"});
export const fullDate = calendar({weekday: "long", month: "long", day: "numeric"});

const clock = new Intl.DateTimeFormat("en-US", {hour: "numeric", minute: "2-digit"});
/** A scheduled start, in the reader's own time zone. */
export const localTime = (datetime: string) => clock.format(new Date(datetime));

export const innings = (outs: number) => `${Math.floor(outs / 3)}.${outs % 3}`;
export const era = (line: Pick<Line, "earned_runs" | "outs">) => (
  line.outs ? ((27 * line.earned_runs) / line.outs).toFixed(2) : "—"
);
export const strikeRate = (line: Pick<Line, "pitches" | "strikes">) => (
  line.pitches ? `${Math.round((100 * line.strikes) / line.pitches)}%` : "—"
);
export const pitchesPerInning = (line: Pick<Line, "pitches" | "outs">) => (
  line.outs ? decimal((3 * line.pitches) / line.outs) : "—"
);

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${integer.format(count)} ${count === 1 ? one : many}`;
}

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const SMALL_NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
/** Counts below ten as words, for use in sentences. */
export const inWords = (count: number) => SMALL_NUMBERS[count] ?? integer.format(count);

export function ordinal(value: number): string {
  const suffix = value % 100 >= 11 && value % 100 <= 13 ? "th" : {1: "st", 2: "nd", 3: "rd"}[value % 10] ?? "th";
  return `${value}${suffix}`;
}

/** The first word and any initial are the given name; surnames can be several words. */
export function splitName(fullName: string): {first: string; last: string} {
  const match = /^(\S+(?: [A-Z]\.)?) (.+)$/.exec(fullName.trim());
  return match ? {first: match[1]!, last: match[2]!} : {first: "", last: fullName.trim()};
}

/** Surnames for a list of people, with an initial where two share one. */
export function surnames(names: readonly string[]): Map<string, string> {
  const people = [...new Set(names)].map((name) => ({name, ...splitName(name)}));
  return new Map(people.map(({name, first, last}) => {
    const shared = first && people.some((other) => other.name !== name && other.last === last);
    return [name, shared ? `${first[0]}. ${last}` : last];
  }));
}

const ROUNDS: Record<GameType, string | null> = {
  R: null, F: "Wild Card Series", D: "Division Series", L: "Championship Series", W: "World Series",
};
export const roundName = (type: GameType) => ROUNDS[type];

export const boxScoreUrl = (gamePk: number) => `https://www.mlb.com/gameday/${gamePk}/final/box`;
export const gamedayUrl = (gamePk: number) => `https://www.mlb.com/gameday/${gamePk}`;
