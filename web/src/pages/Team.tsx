import {Fragment, Suspense, useState} from "react";
import type {ArmGroup, BullpenArm, Club, LastGame, RotationArm, Starter, TeamReport} from "../contract";
import {Board, BoardSection} from "../components/Board";
import {ClubPicker} from "../components/ClubPicker";
import {BullpenPair} from "../components/Matchup";
import {PlateGrid, PlateLegend, RELIEF_OUTING, RowTag, START, type GridRow} from "../components/PlateGrid";
import {Relay} from "../components/Relay";
import {SeasonOverScene} from "../components/SeasonOverScene";
import {StaffTable} from "../components/StaffTable";
import {Trend, TREND_METRICS} from "../components/Trend";
import {Empty, Logo, OutsideLink, Pair, PitcherLink, Portrait, Section, table, Tabs} from "../components/ui";
import {bullpenBriefing} from "../lib/briefing";
import {useClubs, useData, useMeta} from "../lib/data";
import {
  boxScoreUrl, capitalize, fullDate, gamedayUrl, innings, integer, inWords, localTime, plural, roundName, shortDate, surnames,
} from "../lib/format";
import {useNow} from "../lib/now";
import {pitcherHref, teamHref} from "../lib/route";
import {gameClock, mean, trailing, type TrendMetric} from "../lib/workload";
import css from "./Team.module.css";

function Briefing({report, club}: {report: TeamReport; club: Club}) {
  const ids = new Map(report.bullpen.arms.map((arm) => [arm.name, arm.pitcher_id]));
  const short = surnames(report.bullpen.arms.map((arm) => arm.name));
  return bullpenBriefing(report, club.nickname).map((piece, index) => (
    typeof piece === "string"
      ? <Fragment key={index}>{piece}</Fragment>
      : <a key={index} href={pitcherHref(ids.get(piece.person)!)}>{short.get(piece.person)}</a>
  ));
}

/** Letters that fit beside two weeks of plates on a phone. */
const LONG_NAME = 9;
const GROUPS: Record<ArmGroup, string | undefined> = {
  active: undefined, other: "Also pitched in relief", unavailable: "No longer active",
};

function BullpenGrid({report}: {report: TeamReport}) {
  const {dates, games, arms} = report.bullpen;
  const short = surnames(arms.map((arm) => arm.name));
  const row = (arm: BullpenArm): GridRow => ({
    key: arm.pitcher_id, long: short.get(arm.name)!.length > LONG_NAME,
    head: (
      <>
        <PitcherLink id={arm.pitcher_id}>{short.get(arm.name)}</PitcherLink>
        {arm.closer ? <RowTag title="Depth-chart closer">Closer</RowTag> : null}
        {arm.badge && arm.group !== "unavailable" ? <RowTag title={arm.badge_description ?? undefined}>{arm.badge}</RowTag> : null}
      </>
    ),
    values: arm.pitches, starts: arm.start_days, games, away: arm.group === "unavailable",
    totals: [3, 5, 14].map((days) => trailing(arm.pitches, days)),
  });
  return (
    <BoardSection>
      <PlateGrid
        label="Pitches by each reliever on each of the last 14 days" dates={dates} totals={["3 day", "5 day", "14 day"]} scale={RELIEF_OUTING}
        groups={(["active", "other", "unavailable"] as const).map((group) => ({
          title: GROUPS[group], rows: arms.filter((arm) => arm.group === group).map(row),
        }))}
      />
      <PlateLegend scale={RELIEF_OUTING} starts={arms.some((arm) => arm.start_days.length)} />
    </BoardSection>
  );
}

function RotationGrid({report}: {report: TeamReport}) {
  const {dates, games} = report.bullpen;
  const short = surnames(report.rotation.map((arm) => arm.name));
  const row = (arm: RotationArm): GridRow => ({
    key: arm.pitcher_id, long: short.get(arm.name)!.length > LONG_NAME,
    head: <PitcherLink id={arm.pitcher_id}>{short.get(arm.name)}</PitcherLink>,
    values: arm.pitches, starts: arm.start_days, games,
    totals: [
      arm.days_rest ?? "–",
      arm.recent_starts.length ? Math.round(mean(arm.recent_starts.map((start) => start.pitches))) : "–",
      trailing(arm.pitches, 14),
    ],
  });
  return (
    <BoardSection title="Rotation">
      {report.rotation.length ? (
        <>
          <PlateGrid
            label="Pitches by each active starter on each of the last 14 days, with his full days of rest and average over recent starts"
            dates={dates} totals={["Rest", "Avg.", "14 day"]} scale={START} groups={[{rows: report.rotation.map(row)}]}
          />
          <PlateLegend scale={START} />
        </>
      ) : <p>MLB lists no active starters for this team.</p>}
    </BoardSection>
  );
}

function LastGameSection({game, club}: {game: LastGame; club: Club}) {
  const clubs = useClubs();
  const pitches = game.pitchers.reduce((sum, row) => sum + row.pitches, 0);
  const sides = game.home.team_id === club.team_id ? [game.home, game.away] : [game.away, game.home];
  const [mine, theirs] = sides.map((side) => side.score) as [number, number];
  const rival = clubs(sides[1]!.team_id)!;
  const round = roundName(game.game_type);
  return (
    <Section
      title="Last game"
      note={(
        <>
          The {club.nickname} {mine > theirs ? "beat" : "lost to"} the {rival.nickname} <span className={css.whole}>{Math.max(mine, theirs)}–{Math.min(mine, theirs)}</span> on {fullDate(game.date)}
          {round ? `, in the ${round}` : ""}. {game.pitchers.length === 1 ? "One pitcher" : capitalize(`${inWords(game.pitchers.length)} pitchers`)} threw {integer.format(pitches)} pitches.
        </>
      )}
      aside={<OutsideLink href={boxScoreUrl(game.game_pk)}>Box score</OutsideLink>}
    >
      <div className={css.score}>
        {sides.map((side) => {
          const lost = side.score < Math.max(...sides.map((other) => other.score)) ? css.lost : undefined;
          return (
            <Fragment key={side.team_id}>
              <Logo teamId={side.team_id} size={36} />
              <a href={teamHref(clubs(side.team_id)!.abbreviation)}>{clubs(side.team_id)!.nickname}</a>
              <b className={lost}>{side.score}</b>
            </Fragment>
          );
        })}
      </div>
      <Relay staff={game.pitchers} />
      <table className={table.base} style={{marginTop: 18}} data-table="last-game">
        <thead>
          <tr>
            <th scope="col">Pitcher</th><th scope="col">IP</th><th scope="col">H</th><th scope="col">R</th>
            <th scope="col">BB</th><th scope="col">K</th><th scope="col" className={table.medium}>HR</th>
            <th scope="col" className={table.strong}>Pitches</th>
          </tr>
        </thead>
        <tbody>
          {game.pitchers.map((row) => (
            <tr key={row.pitcher_id}>
              <th scope="row"><PitcherLink id={row.pitcher_id}>{row.name}</PitcherLink></th>
              <td>{innings(row.outs)}</td><td>{row.hits}</td><td>{row.runs}</td><td>{row.walks}</td>
              <td>{row.strikeouts}</td><td className={table.medium}>{row.home_runs}</td><td className={table.strong}>{row.pitches}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

const TALLEST_START = 110;

function StartBars({starter}: {starter: Starter}) {
  const clubs = useClubs();
  const starts = starter.recent_starts.toReversed();
  return (
    <ol className={css.starts} aria-label="Pitches in his last starts">
      {starts.map((start, index) => (
        <li key={start.game_pk} title={`${fullDate(start.date)} against the ${clubs(start.opponent_id)?.nickname}: ${innings(start.outs)} innings`}>
          <b>{start.pitches}</b>
          <i style={{height: Math.max(3, (Math.min(start.pitches, TALLEST_START) / TALLEST_START) * 48)}} />
          <small>{shortDate(start.date).slice(starts[index - 1]?.date.slice(0, 7) === start.date.slice(0, 7) ? 4 : 0)}</small>
        </li>
      ))}
    </ol>
  );
}

function rest(starter: Starter): string {
  if (starter.days_rest == null) return "First start of the season";
  if (!starter.relief_pitches_since_start) return `${plural(starter.days_rest, "day")} of rest`;
  return `Last started ${shortDate(starter.recent_starts[0]!.date)}, with ${plural(starter.relief_pitches_since_start, "relief pitch", "relief pitches")} since`;
}

function ProbableStarter({starter, teamId, team}: {starter: Starter | null; teamId: number | undefined; team: string}) {
  return (
    <div className={css.starter}>
      {starter ? <Portrait pitcherId={starter.pitcher_id} width={58} /> : null}
      <div className={css.who}>
        <p className={css.team}>{teamId ? <Logo teamId={teamId} size={22} /> : null}{team}</p>
        <strong>{starter ? <PitcherLink id={starter.pitcher_id}>{starter.name}</PitcherLink> : "Not announced"}</strong>
      </div>
      {starter ? <p className={css.rest}>{rest(starter)}</p> : null}
      {starter?.recent_starts.length ? <StartBars starter={starter} /> : null}
    </div>
  );
}

function NextGameSection({report, club}: {report: TeamReport; club: Club}) {
  const {next_game: game} = report;
  const {postseason_end: seasonEnd, replay_date: replay} = useMeta();
  const clubs = useClubs();
  const now = useNow();
  if (!game) {
    return (
      <Section title="No more games">
        <SeasonOverScene phase={now <= Date.parse(`${seasonEnd}T23:59:59-04:00`) ? "postseason" : "offseason"} />
        {replay ? <a className={css.link} href={`?replay${teamHref(club.abbreviation)}`}>See this page on the morning of {fullDate(replay)}</a> : null}
      </Section>
    );
  }
  const clock = gameClock(game.datetime, now);
  const rival = clubs(game.opponent_id);
  const rivalName = rival?.nickname ?? game.opponent_name;
  const round = roundName(game.game_type);
  return (
    <Section
      title="Next game"
      note={(
        <>
          The {club.nickname} {game.is_home ? "host" : "visit"} the {rivalName} on {fullDate(game.date)} at {localTime(game.datetime)}
          {round ? `, in the ${round}` : ""}.{game.is_rest_day ? ` They are off ${fullDate(game.schedule_date)}.` : ""}
          {clock === "upcoming" ? null : <span className={css.status}>{clock === "live" ? "Likely under way" : "Likely over"}</span>}
        </>
      )}
      aside={<OutsideLink href={gamedayUrl(game.game_pk)}>Gameday</OutsideLink>}
    >
      <div className={css.starters}>
        <h3>Starting pitchers</h3>
        <ProbableStarter starter={game.probable} teamId={club.team_id} team={club.nickname} />
        <ProbableStarter starter={game.opponent_probable} teamId={rival?.team_id} team={rivalName} />
      </div>
      {report.bullpen_rank && report.opponent_bullpen_rank ? (
        <div className={css.bullpens}>
          <h3>Bullpen pitches, last three days</h3>
          <BullpenPair
            mine={{teamId: club.team_id, name: club.nickname, rank: report.bullpen_rank}}
            theirs={{teamId: rival!.team_id, name: rivalName, rank: report.opponent_bullpen_rank}}
          />
        </div>
      ) : null}
      {rival ? <a className={css.link} href={teamHref(rival.abbreviation)}>Open the {rival.nickname} page</a> : null}
    </Section>
  );
}

function TrendSection({teamId}: {teamId: number}) {
  const [metric, setMetric] = useState<TrendMetric>("rp");
  return (
    <Section title="How the load is trending">
      <div className={css.trend}><Tabs label="Trend" options={TREND_METRICS} value={metric} onChange={setMetric} /></div>
      <Suspense fallback={<Empty>Loading…</Empty>}><Trend teamId={teamId} metric={metric} /></Suspense>
    </Section>
  );
}

export function TeamPage({abbreviation}: {abbreviation: string | null}) {
  const {clubs, favorite_team_ids: favorites} = useMeta();
  const club = clubs.find((item) => item.abbreviation.toLowerCase() === abbreviation)
    ?? clubs.find((item) => item.team_id === favorites[0])!;
  const report = useData<TeamReport>(`teams/${club.abbreviation.toLowerCase()}.json`);
  return (
    <>
      <ClubPicker teamId={club.team_id} />
      <Board
        key={club.team_id} title={club.nickname}
        logo={<Logo teamId={club.team_id} size={100} />} asideWidth={146}
        aside={<p className={css.record}><span className="sr-only">Record: </span>{report.wins}–{report.losses}</p>}
        say={<Briefing report={report} club={club} />}
      >
        <BullpenGrid report={report} />
        <RotationGrid report={report} />
      </Board>
      <Pair>
        <LastGameSection game={report.last_game} club={club} />
        <NextGameSection report={report} club={club} />
      </Pair>
      <TrendSection teamId={club.team_id} />
      <Section title="The staff this season" note={`Regular-season pitches thrown for the ${club.nickname}.`}>
        <StaffTable staff={report.staff} />
      </Section>
    </>
  );
}
