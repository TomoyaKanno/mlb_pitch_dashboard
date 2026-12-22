import {useState} from "react";
import type {Outing, PitcherReport, PitcherSeason} from "../contract";
import {LineChart} from "../components/LineChart";
import {Card, Logo, PageHeader, Portrait, Tiles} from "../components/ui";
import {useClubs, useData, useMeta} from "../lib/data";
import {
  boxScoreUrl, era, innings, integer, pitchesPerInning, plural, roundName, shortDate, strikeRate,
} from "../lib/format";
import {teamHref} from "../lib/route";
import {dayNumber, pitchesByDay, seasonBand, seasonCurve} from "../lib/workload";

const COLLAPSED = 12;

function History({seasons}: {seasons: readonly PitcherSeason[]}) {
  const current = seasons.at(-1)!;
  const prior = seasons.slice(0, -1);
  const worked = prior.filter((season) => season.total > 0);
  const lastDay = Math.max(...seasons.map((season) => season.season_days));
  const previous = prior.at(-1)!;
  const meta = useMeta();
  const finished = meta.generated_at.slice(0, 10) > meta.regular_season_end;
  return (
    <Card
      title="Season by season"
      note={worked.length
        ? "Cumulative regular-season pitches by day of the season."
        : `No MLB pitches from ${prior[0]!.season} to ${previous.season}, so there is nothing to compare with yet.`}
    >
      <LineChart
        label={`Cumulative pitches in ${current.season} compared with earlier seasons`}
        fromZero
        lines={[
          {name: String(current.season), points: seasonCurve(current), style: "main"},
          ...(previous.total ? [{name: String(previous.season), points: seasonCurve(previous), style: "reference" as const}] : []),
        ]}
        band={worked.length > 1 ? seasonBand(worked, lastDay) : undefined}
        xTicks={[{x: lastDay * 0.06, label: "Opening day"}, {x: lastDay / 2, label: "Midseason"}, {x: lastDay * 0.95, label: "Final day"}]}
        formatY={(value) => integer.format(value)}
        tooltip={(x, values) => (
          <>
            <strong>Day {Math.round(x) + 1}</strong>
            {values.map((value) => <span key={value.name}>{value.name}: {integer.format(value.y)}</span>)}
          </>
        )}
      />
      <p className="keys">
        <span className="key main">{current.season}</span>
        {previous.total ? <span className="key reference">{previous.season}</span> : null}
        {worked.length > 1 ? <span className="key band">{worked[0]!.season}–{worked.at(-1)!.season} range</span> : null}
      </p>
      <table className="data">
        <thead>
          <tr>
            <th scope="col">Season</th>
            {finished ? null : <th scope="col">By this day</th>}
            <th scope="col">Full season</th>
          </tr>
        </thead>
        <tbody>
          {seasons.toReversed().map((season) => (
            <tr key={season.season}>
              <th scope="row">{season.season}</th>
              {finished ? null : <td className="key-value">{integer.format(pitchesByDay(season, current.season_days))}</td>}
              <td className={finished ? "key-value" : undefined}>
                {finished || season !== current ? integer.format(season.total) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** Full days off before an outing, from the outing that preceded it. */
function restBefore(outings: readonly Outing[], index: number): string {
  const previous = outings[index + 1];
  if (!previous) return "—";
  return String(Math.max(0, dayNumber(outings[index]!.date) - dayNumber(previous.date) - 1));
}

function OutingLog({outings}: {outings: readonly Outing[]}) {
  const [expanded, setExpanded] = useState(false);
  const club = useClubs();
  if (!outings.length) {
    return <Card title="Outings"><p className="empty">He hasn't pitched in the majors this season.</p></Card>;
  }
  return (
    <Card title="Outings" note="Newest first. Days off counts full days since the previous outing.">
      <table className="data outings">
        <thead>
          <tr>
            <th scope="col">Game</th><th scope="col">Pitches</th><th scope="col">Days off</th><th scope="col">IP</th>
            <th scope="col" className="medium">Strikes</th><th scope="col" className="medium">H</th>
            <th scope="col">R</th><th scope="col">BB</th><th scope="col">K</th><th scope="col" className="medium">HR</th>
          </tr>
        </thead>
        <tbody>
          {outings.slice(0, expanded ? undefined : COLLAPSED).map((outing, index) => (
            <tr key={outing.game_pk} className={outing.game_type === "R" ? undefined : "postseason"}>
              <th scope="row">
                <a href={boxScoreUrl(outing.game_pk)} target="_blank" rel="noreferrer" title={roundName(outing.game_type) ?? undefined}>
                  {shortDate(outing.date)} {outing.is_home ? "vs" : "at"} {club(outing.opponent_id)?.abbreviation}
                </a>
                {outing.started ? <span className="badge">Start</span> : null}
                {outing.started !== (outing.adjusted_role === "SP")
                  ? <span className="badge" title="Role after adjustment">{outing.started ? "Opener" : "Bulk"}</span> : null}
              </th>
              <td className="key-value">{outing.pitches}</td><td>{restBefore(outings, index)}</td><td>{innings(outing.outs)}</td>
              <td className="medium">{strikeRate(outing)}</td><td className="medium">{outing.hits}</td>
              <td>{outing.runs}</td><td>{outing.walks}</td><td>{outing.strikeouts}</td><td className="medium">{outing.home_runs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {outings.length > COLLAPSED ? (
        <button type="button" className="more" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer" : `Show all ${outings.length} outings`}
        </button>
      ) : null}
    </Card>
  );
}

export function PitcherPage({pitcherId}: {pitcherId: number}) {
  const report = useData<PitcherReport>(`pitchers/${pitcherId}.json`);
  const club = useClubs()(report.team_id)!;
  const regular = report.outings.filter((outing) => outing.game_type === "R");
  const postseason = report.outings.filter((outing) => outing.game_type !== "R");
  const total = (rows: readonly Outing[], key: "pitches" | "strikes" | "outs" | "earned_runs" | "strikeouts" | "walks") => (
    rows.reduce((sum, row) => sum + row[key], 0)
  );
  const line = {
    pitches: total(regular, "pitches"), strikes: total(regular, "strikes"),
    outs: total(regular, "outs"), earned_runs: total(regular, "earned_runs"),
  };
  return (
    <>
      <PageHeader title={report.name} aside={<Portrait pitcherId={pitcherId} width={64} />}>
        <p className="note">
          <Logo teamId={report.team_id} size={20} /> <a href={teamHref(club.abbreviation)}>{club.name}</a>
          {" · "}{plural(regular.length, "game")}, {plural(regular.filter((outing) => outing.started).length, "start")}
        </p>
      </PageHeader>
      <Tiles
        items={[
          {label: "Pitches", value: integer.format(line.pitches)},
          {label: "Innings", value: innings(line.outs)},
          {label: "Pitches per inning", value: pitchesPerInning(line)},
          {label: "Strikes", value: strikeRate(line)},
          {label: "Strikeouts, walks", value: `${total(regular, "strikeouts")}, ${total(regular, "walks")}`},
          {label: "ERA", value: era(line)},
          ...(postseason.length ? [{label: "Postseason pitches", value: integer.format(total(postseason, "pitches"))}] : []),
        ]}
      />
      <div className="columns">
        <History seasons={report.seasons} />
        <OutingLog outings={report.outings} />
      </div>
    </>
  );
}
