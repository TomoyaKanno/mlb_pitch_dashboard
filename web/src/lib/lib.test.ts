import {describe, expect, it} from "vitest";
import {era, innings, shortName, signed, splitName, decimal} from "./format";
import {parseRoute} from "./route";

describe("format", () => {
  it("shows baseball innings and rates", () => {
    expect([innings(0), innings(17), innings(27)]).toEqual(["0.0", "5.2", "9.0"]);
    expect(era({earned_runs: 2, outs: 17})).toBe("3.18");
    expect(era({earned_runs: 3, outs: 0})).toBe("—");
    expect([signed(1.25, decimal), signed(-2, decimal), signed(0, decimal)]).toEqual(["+1.3", "−2.0", "0.0"]);
  });

  it("keeps suffixes with the last name", () => {
    expect(splitName("Lance McCullers Jr.")).toEqual({first: "Lance", last: "McCullers Jr."});
    expect(shortName("Daniel Lynch IV")).toBe("D. Lynch IV");
    expect(shortName("Luis De León")).toBe("L. De León");
    expect(shortName("José A. Ferrer")).toBe("J. Ferrer");
    expect(shortName("Ichiro")).toBe("Ichiro");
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
});
