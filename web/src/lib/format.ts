import type {GameType, Line} from "../contract";

export const integer = new Intl.NumberFormat("en-US");
const oneDecimal = new Intl.NumberFormat("en-US", {minimumFractionDigits: 1, maximumFractionDigits: 1});
export const decimal = (value: number) => oneDecimal.format(value);
export const percent = (share: number) => `${oneDecimal.format(share * 100)}%`;

export function signed(value: number, format: (value: number) => string): string {
  return value > 0 ? `+${format(value)}` : value < 0 ? `−${format(-value)}` : format(0);
}

/** Calendar dates in the data have no time zone, so they are read and shown as UTC. */
const calendar = (options: Intl.DateTimeFormatOptions) => {
  const formatter = new Intl.DateTimeFormat("en-US", {...options, timeZone: "UTC"});
  return (date: string) => formatter.format(new Date(`${date}T00:00:00Z`));
};
export const shortDate = calendar({month: "short", day: "numeric"});
export const dayDate = calendar({weekday: "short", month: "short", day: "numeric"});
export const longDate = calendar({month: "long", day: "numeric", year: "numeric"});

/** A scheduled start, in the reader's own time zone. */
export function localTime(datetime: string): string {
  return new Intl.DateTimeFormat("en-US", {hour: "numeric", minute: "2-digit"}).format(new Date(datetime));
}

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

export function plural(count: number, noun: string): string {
  return `${integer.format(count)} ${noun}${count === 1 ? "" : "s"}`;
}

/** The first word and any initial are the given name; surnames can be several words. */
export function splitName(fullName: string): {first: string; last: string} {
  const match = /^(\S+(?: [A-Z]\.)?) (.+)$/.exec(fullName.trim());
  return match ? {first: match[1]!, last: match[2]!} : {first: "", last: fullName.trim()};
}

export function shortName(fullName: string): string {
  const {first, last} = splitName(fullName);
  return first ? `${first[0]}. ${last}` : last;
}

export const lastNames = (names: readonly string[]) => names.map((name) => splitName(name).last).join(", ");

const ROUNDS: Record<GameType, string | null> = {
  R: null, F: "Wild Card Series", D: "Division Series", L: "Championship Series", W: "World Series",
};
export const roundName = (type: GameType) => ROUNDS[type];

export const boxScoreUrl = (gamePk: number) => `https://www.mlb.com/gameday/${gamePk}/final/box`;
export const gamedayUrl = (gamePk: number) => `https://www.mlb.com/gameday/${gamePk}`;
