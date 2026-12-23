import {describe, expect, it} from "vitest";
import {decimal, era, innings, ordinal, plural, signed, splitName, surnames} from "./format";
import {parseRoute, routeFile} from "./route";
import {spread} from "./spread";

describe("format", () => {
  it("shows baseball innings and rates", () => {
    expect([innings(0), innings(17), innings(27)]).toEqual(["0.0", "5.2", "9.0"]);
    expect(era({earned_runs: 2, outs: 17})).toBe("3.18");
    expect(era({earned_runs: 3, outs: 0})).toBe("—");
    expect([1.25, -2, 0, 0.04, -0.04].map((value) => signed(value, decimal))).toEqual(["+1.3", "−2.0", "0.0", "0.0", "0.0"]);
  });

  it("keeps suffixes and compound surnames together", () => {
    expect(splitName("Lance McCullers Jr.")).toEqual({first: "Lance", last: "McCullers Jr."});
    expect(splitName("José A. Ferrer").last).toBe("Ferrer");
    expect(splitName("Simeon Woods Richardson").last).toBe("Woods Richardson");
    expect(splitName("Ichiro").last).toBe("Ichiro");
  });

  it("adds an initial only where two people share a surname", () => {
    const short = surnames(["Edwin Díaz", "Yimi García", "Alexis Díaz", "Edwin Díaz"]);
    expect([...short.values()]).toEqual(["E. Díaz", "García", "A. Díaz"]);
  });

  it("writes counts and places as words", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 30].map(ordinal).join(" ")).toBe("1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 30th");
    expect([plural(1, "pitch", "pitches"), plural(1200, "pitch", "pitches"), plural(2, "day")]).toEqual(["1 pitch", "1,200 pitches", "2 days"]);
  });
});

describe("label spreading", () => {
  const clear = (boxes: {x: number; y: number}[]) => boxes.every((a, i) => boxes.slice(i + 1).every((b) => (
    Math.abs(a.x - b.x) >= 29.9 || Math.abs(a.y - b.y) >= 19.9
  )));

  it("separates a crowd inside the plot and leaves loners alone", () => {
    const crowd = Array.from({length: 12}, (_, index) => ({x: 200 + (index % 4) * 6, y: 100 + index * 2}));
    const placed = spread([{x: 40, y: 20}, ...crowd], 30, 20, {width: 400, height: 220});
    expect(clear(placed)).toBe(true);
    expect(placed[0]).toEqual({x: 40, y: 20});
    expect(placed.every(({x, y}) => x >= 15 && x <= 385 && y >= 10 && y <= 210)).toBe(true);
  });

  it("separates two labels at the same spot", () => {
    expect(clear(spread([{x: 50, y: 50}, {x: 50, y: 50}], 30, 20, {width: 100, height: 100}))).toBe(true);
  });
});

describe("routes", () => {
  it("opens bookmarked pages and falls back to the default team", () => {
    expect(parseRoute("#/team/bal")).toEqual({page: "team", club: "bal"});
    expect(parseRoute("#/pitchers/676263")).toEqual({page: "pitcher", id: 676263});
    expect(parseRoute("#/pitchers/nobody")).toEqual({page: "pitchers"});
    expect(parseRoute("#/season")).toEqual({page: "season"});
    expect(parseRoute("")).toEqual({page: "team", club: null});
    expect(parseRoute("#/unknown")).toEqual({page: "team", club: null});
  });

  it("knows which file each page opens with", () => {
    expect(["", "#/team/bal", "#/bullpens", "#/season", "#/pitchers", "#/pitchers/7", "#/roles"].map((hash) => routeFile(parseRoute(hash)))).toEqual([
      null, "teams/bal.json", "bullpens.json", "season.json", "pitchers.json", "pitchers/7.json", "reviews.json",
    ]);
  });
});
