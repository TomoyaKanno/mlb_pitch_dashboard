import {describe, expect, it} from "vitest";
import type {ArmGroup, BullpenArm, LeagueRank, NextGame, TeamReport} from "../contract";
import {bullpenBriefing, rankIn, standing, type Piece} from "./briefing";

const asText = (pieces: readonly Piece[]) => pieces.map((piece) => (typeof piece === "string" ? piece : piece.person)).join("");
const arm = (name: string, group: ArmGroup = "active"): BullpenArm => ({
  pitcher_id: name.length, name, group, closer: false, pitches: [], start_days: [], badge: null, badge_description: null,
});
interface Scene {
  last?: string[];
  straight?: string[];
  idle?: string[];
  played?: number;
  over?: boolean;
  rank?: LeagueRank;
}
/** Sunday morning, September 20: the last day on the board is Saturday. */
function brief({last = [], straight = [], idle = [], played = 1, over = false, rank}: Scene): string {
  const arms = ["Díaz", "Vesia", "Scott", "Phillips", "Stewart", "Sasaki", "Bubic", "Henriquez"].map((name) => arm(name));
  return asText(bullpenBriefing({
    as_of_date: "2026-09-20",
    next_game: over ? null : {} as NextGame,
    bullpen: {
      dates: ["2026-09-18", "2026-09-19"], games: [1, played], arms: [...arms, arm("Miller", "unavailable")],
      glance: {last_day: last, back_to_back: straight, idle},
    },
    bullpen_rank: rank ?? null,
  } as unknown as TeamReport, "Dodgers"));
}

describe("bullpen briefing", () => {
  it("names who pitched, who pitched twice, and who did not", () => {
    expect(brief({last: ["Díaz", "Vesia", "Phillips"], straight: ["Díaz"], idle: ["Stewart", "Sasaki"], rank: {pitches: 210, teams: 30, more: 9, fewer: 20}})).toBe(
      "Díaz, Vesia and Phillips pitched in relief Saturday. Díaz has pitched two days in a row. "
      + "Stewart and Sasaki haven't pitched in three days. The bullpen has thrown 210 pitches in three days, 10th most in baseball.",
    );
  });

  it("says when the team was off or nobody was needed", () => {
    expect(brief({played: 0, idle: ["Stewart"]})).toBe("The Dodgers were off Saturday. Stewart hasn't pitched in three days.");
    expect(brief({})).toBe("No active reliever pitched Saturday.");
  });

  it("counts a crowd instead of listing it", () => {
    const seven = ["Díaz", "Vesia", "Scott", "Phillips", "Stewart", "Sasaki", "Bubic"];
    expect(brief({last: seven})).toBe("Seven relievers pitched in relief Saturday.");
    expect(brief({played: 0, idle: [...seven, "Henriquez"], rank: {pitches: 0, teams: 30, more: 29, fewer: 0}})).toBe(
      "The Dodgers were off Saturday. No active reliever has pitched in three days.",
    );
  });

  it("looks back once the season is over", () => {
    expect(brief({over: true, last: ["Díaz"]})).toBe("Their season ended Saturday, September 19. Díaz pitched in relief that day.");
  });
});

describe("standing among teams", () => {
  const place = (more: number, fewer: number, teams = 30) => standing({teams, more, fewer});

  it("counts from the bottom only near the bottom", () => {
    expect([place(0, 29), place(9, 20), place(15, 14), place(28, 1), place(29, 0)]).toEqual([
      "the most in baseball", "10th most in baseball", "16th most in baseball", "2nd fewest in baseball", "the fewest in baseball",
    ]);
    expect(place(1, 2, 4)).toBe("2nd most of the four teams still playing");
  });

  it("says when teams share a place", () => {
    expect(place(2, 0, 4)).toBe("tied for 3rd most of the four teams still playing");
    expect(place(28, 0)).toBe("tied for the fewest in baseball");
    expect(place(9, 18)).toBe("tied for 10th most in baseball");
  });

  it("gives ties the better place", () => {
    expect([90, 70, 70, 20].map((value) => rankIn([90, 70, 70, 20], value))).toEqual([1, 2, 2, 4]);
  });
});
