import {useState} from "react";
import type {Outing, PitcherReport, PitcherSeason} from "../contract";
import {Board, Plates} from "../components/Board";
import {ChartKeys, LineChart} from "../components/LineChart";
import {SeasonCalendar} from "../components/SeasonCalendar";
import {Empty, MoreButton, Portrait, Section, table} from "../components/ui";
import {useClubs, useData, useMeta, useSeasonFinished} from "../lib/data";
import {
  boxScoreUrl, era, fullDate, innings, integer, inWords, pitchesPerInning, plural, roundName, shortDate, splitName, strikeRate,
} from "../lib/format";
import {teamHref} from "../lib/route";
import {dayNumber, dayToDate, mean, pitchesByDay, seasonBand, seasonCurve} from "../lib/workload";
import css from "./Pitcher.module.css";

const COLLAPSED = 12;
const RECENT = 5;
const regularSeason = (outing: Outing) => outing.game_type === "R";
/** Full days off between two outings. */
const daysOff = (later: Outing, earlier: Outing) => Math.max(0, dayNumber(later.date) - dayNumber(earlier.date) - 1);

/** What he did last and what his recent work looks like. Outings run newest first. */
function Summary({report}: {report: PitcherReport}) {
  const clubs = useClubs();
  const [latest] = report.outings;
  // The club he pitched for that day, which a trade may have changed since.
  const club = clubs(latest?.team_id ?? report.team_id)!;
  const team = <a href={teamHref(club.abbreviation)}>{club.nickname}</a>;
  if (!latest) return <>He is with the {team} and hasn't pitched in the majors this season.</>;
  const same = report.outings.filter((outing) => outing.started === latest.started).slice(0, RECENT);
  return (
    <>
      He last pitched {fullDate(latest.date)}, throwing {plural(latest.pitches, "pitch", "pitches")} for the {team} against
      the {clubs(latest.opponent_id)?.nickname}.
      {same.length > 1 ? (
        ` His last ${inWords(same.length)} ${latest.started ? "starts" : "relief outings"} have averaged ${Math.round(mean(same.map((outing) => outing.pitches)))} pitches.`
      ) : ""}
    </>
  );
}

function History({seasons}: {seasons: readonly PitcherSeason[]}) {
  const current = seasons.at(-1)!;
  const prior = seasons.slice(0, -1);
  const worked = prior.filter((season) => season.total > 0);
  const lastDay = Math.max(...seasons.map((season) => season.season_days));
  const previous = prior.at(-1)!;
  const finished = useSeasonFinished();
  const now = pitchesByDay(current, current.season_days);
  const then = finished ? previous.total : pitchesByDay(previous, current.season_days);
  const change = then ? Math.round((now / then - 1) * 100) : 0;
  return (
    <Section title="Season by season">
      <p className={css.lead}>
        {!worked.length
          ? `He threw no major-league pitches from ${prior[0]!.season} to ${previous.season}, so there is nothing to compare with yet.`
          : then
            ? `He ${finished ? "threw" : "has thrown"} ${integer.format(now)} pitches, ${change ? `${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} than` : "the same as"} ${finished ? `in ${previous.season}` : `by this point of ${previous.season}`}.`
            : `He threw no major-league pitches ${finished || !previous.total ? `in ${previous.season}` : `by this point of ${previous.season}`}.`}
      </p>
      <div className={css.history}>
        <div>
          <LineChart
            label={`Cumulative pitches in ${current.season} compared with earlier seasons`}
            fromZero
            lines={[
              {name: String(current.season), points: seasonCurve(current), style: "main"},
              ...(previous.total ? [{name: String(previous.season), points: seasonCurve(previous), style: "reference" as const}] : []),
            ]}
            band={worked.length > 1 ? seasonBand(worked, lastDay) : undefined}
            xTicks={[{x: lastDay * 0.07, label: "Opening day"}, {x: lastDay / 2, label: "Midseason"}, {x: lastDay * 0.95, label: "Final day"}]}
            formatY={(value) => integer.format(value)}
            tooltip={(x, values) => (
              <>
                <strong>Day {Math.round(x) + 1}</strong>
                {values.map((value) => <span key={value.name}>{value.name}: {integer.format(value.y)}</span>)}
              </>
            )}
          />
          <ChartKeys items={[
            {label: String(current.season), style: "main"},
            ...(previous.total ? [{label: String(previous.season), style: "reference" as const}] : []),
            ...(worked.length > 1 ? [{label: `${worked[0]!.season}–${worked.at(-1)!.season} range`, style: "band" as const}] : []),
          ]} />
        </div>
        <table className={table.base}>
          <thead>
            <tr>
              <th scope="col">Season</th>
              {finished ? null : <th scope="col" className={table.strong}>By this day</th>}
              <th scope="col" className={finished ? table.strong : undefined}>Full season</th>
            </tr>
          </thead>
          <tbody>
            {seasons.toReversed().map((season) => (
              <tr key={season.season}>
                <th scope="row">{season.season}</th>
                {finished ? null : <td className={table.strong}>{integer.format(pitchesByDay(season, current.season_days))}</td>}
                <td className={finished ? table.strong : undefined}>
                  {finished || season !== current ? integer.format(season.total) : "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}

function OutingLog({outings}: {outings: readonly Outing[]}) {
  const [expanded, setExpanded] = useState(false);
  const club = useClubs();
  const mixed = outings.some((outing) => outing.started) && outings.some((outing) => !outing.started);
  if (!outings.length) {
    return <Section title="Outings"><Empty>He hasn't pitched in the majors this season.</Empty></Section>;
  }
  return (
    <Section title="Outings" note="Newest first. Days off counts the full days since the outing before.">
      <table className={table.base} data-table="outings">
        <thead>
          <tr>
            <th scope="col">Game</th><th scope="col" className={table.strong}>Pitches</th><th scope="col">Days off</th><th scope="col">IP</th>
            <th scope="col" className={table.medium}>Strikes</th><th scope="col" className={table.medium}>H</th>
            <th scope="col">R</th><th scope="col">BB</th><th scope="col">K</th><th scope="col" className={table.medium}>HR</th>
          </tr>
        </thead>
        <tbody>
          {outings.slice(0, expanded ? undefined : COLLAPSED).map((outing, index) => (
            <tr key={outing.game_pk} className={regularSeason(outing) ? undefined : css.postseason}>
              <th scope="row">
                <a href={boxScoreUrl(outing.game_pk)} target="_blank" rel="noreferrer" title={roundName(outing.game_type) ?? undefined}>
                  {shortDate(outing.date)} {outing.is_home ? "vs" : "at"} {club(outing.opponent_id)?.abbreviation}
                </a>
                {outing.started !== (outing.adjusted_role === "SP")
                  ? <span className={css.role} title="Counted by the job he did">{outing.started ? "Opener" : "Bulk"}</span>
                  : mixed && outing.started ? <span className={css.role}>Start</span> : null}
              </th>
              <td className={table.strong}>{outing.pitches}</td>
              <td>{outings[index + 1] ? daysOff(outing, outings[index + 1]!) : "–"}</td><td>{innings(outing.outs)}</td>
              <td className={table.medium}>{strikeRate(outing)}</td><td className={table.medium}>{outing.hits}</td>
              <td>{outing.runs}</td><td>{outing.walks}</td><td>{outing.strikeouts}</td><td className={table.medium}>{outing.home_runs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {outings.length > COLLAPSED ? (
        <MoreButton onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer" : `Show all ${outings.length} outings`}</MoreButton>
      ) : null}
    </Section>
  );
}

export function PitcherPage({pitcherId}: {pitcherId: number}) {
  const report = useData<PitcherReport>(`pitchers/${pitcherId}.json`);
  const {portraits, generated_at: generated, postseason_end: seasonEnd} = useMeta();
  const {outings, seasons} = report;
  const regular = outings.filter(regularSeason);
  const postseason = outings.filter((outing) => !regularSeason(outing));
  const total = (rows: readonly Outing[], key: "pitches" | "strikes" | "outs" | "earned_runs" | "strikeouts" | "walks") => (
    rows.reduce((sum, row) => sum + row[key], 0)
  );
  const line = {
    pitches: total(regular, "pitches"), strikes: total(regular, "strikes"),
    outs: total(regular, "outs"), earned_runs: total(regular, "earned_runs"),
  };
  const {first, last} = splitName(report.name);
  // Opening day is where the season's day count starts.
  const opener = regular.at(-1);
  const opening = opener ? dayToDate(dayNumber(opener.date) - seasons.at(-1)!.days[0]!) : outings.at(-1)?.date;
  const starts = regular.filter((outing) => outing.started).length;
  const lastDay = postseason[0]?.date ?? dayToDate(dayNumber(opening ?? generated.slice(0, 10)) + seasons.at(-1)!.season_days);
  return (
    <>
      <Board
        title={last} kicker={first} say={<Summary report={report} />}
        aside={portraits ? <Portrait pitcherId={pitcherId} width={84} /> : null} asideWidth={portraits ? 100 : 0}
      >
        {opening ? <SeasonCalendar outings={outings} first={opening} last={lastDay < seasonEnd ? lastDay : seasonEnd} /> : null}
        {regular.length ? (
          <Plates spread items={[
            {label: "Pitches", value: integer.format(line.pitches)},
            {label: "Games", value: regular.length},
            {label: "Starts", value: starts},
            {label: "Innings", value: innings(line.outs)},
            {label: "Per inning", value: pitchesPerInning(line)},
            {label: "Strikes", value: strikeRate(line)},
            {label: "Strikeouts", value: total(regular, "strikeouts")},
            {label: "Walks", value: total(regular, "walks")},
            {label: "ERA", value: era(line)},
            ...(postseason.length ? [{label: "Postseason", value: integer.format(total(postseason, "pitches"))}] : []),
          ]} />
        ) : null}
      </Board>
      <History seasons={seasons} />
      <OutingLog outings={outings} />
    </>
  );
}
