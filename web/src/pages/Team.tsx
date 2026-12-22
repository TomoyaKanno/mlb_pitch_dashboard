import {Suspense, useState} from "react";
import type {LastGame, NextGame, Starter, TeamReport} from "../contract";
import {BullpenBoard} from "../components/BullpenBoard";
import {StaffTable} from "../components/StaffTable";
import {Trend, TREND_METRICS} from "../components/Trend";
import {Card, Logo, PageHeader, PitcherLink, Portrait, restLabel, Segmented} from "../components/ui";
import {useClubs, useData, useMeta} from "../lib/data";
import {
  boxScoreUrl, dayDate, gamedayUrl, innings, integer, lastNames, localTime, plural, roundName, shortDate,
} from "../lib/format";
import {useNow} from "../lib/now";
import {teamHref} from "../lib/route";
import {gameClock, type TrendMetric} from "../lib/workload";
import {SeasonOverScene} from "../SeasonOverScene";

function TeamPicker({teamId}: {teamId: number}) {
  const {clubs, favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  return (
    <div className="team-picker">
      {favorites.map((id) => (
        <a key={id} href={teamHref(club(id)!.abbreviation)} aria-current={id === teamId ? "page" : undefined} aria-label={club(id)!.name}>
          {club(id)!.abbreviation}
        </a>
      ))}
      <select
        aria-label="Choose a team"
        value={favorites.includes(teamId) ? "" : club(teamId)!.abbreviation}
        onChange={(event) => { window.location.hash = teamHref(event.target.value); }}
      >
        <option value="" disabled>All teams</option>
        {clubs.map((item) => <option key={item.team_id} value={item.abbreviation}>{item.name}</option>)}
      </select>
    </div>
  );
}

function Glance({report}: {report: TeamReport}) {
  const {glance, dates} = report.bullpen;
  const rows = [
    {label: `Threw ${shortDate(dates.at(-1)!)}`, names: glance.last_day},
    {label: "Threw both of the last 2 days", names: glance.back_to_back},
    {label: "No pitches in 3 days", names: glance.idle},
  ];
  return (
    <dl className="glance">
      {rows.map((row) => (
        <div key={row.label}>
          <dt>{row.label}</dt>
          <dd>
            {row.names.length ? <><strong>{row.names.length}</strong> {lastNames(row.names)}</> : "Nobody"}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function LastGameCard({game, teamId}: {game: LastGame; teamId: number}) {
  const club = useClubs();
  const pitches = game.pitchers.reduce((sum, row) => sum + row.pitches, 0);
  const side = (score: number, id: number, won: boolean) => (
    <div className={won ? "won" : undefined}>
      <Logo teamId={id} size={32} />
      <a href={teamHref(club(id)!.abbreviation)}>{club(id)!.name}</a>
      <strong>{score}</strong>
    </div>
  );
  return (
    <Card
      title="Last game"
      note={[roundName(game.game_type), dayDate(game.date)].filter(Boolean).join(" · ")}
      aside={<a className="button" href={boxScoreUrl(game.game_pk)} target="_blank" rel="noreferrer">Box score</a>}
    >
      <div className="score">
        {side(game.away.score, game.away.team_id, game.away.score > game.home.score)}
        {side(game.home.score, game.home.team_id, game.home.score > game.away.score)}
      </div>
      <table className="lines">
        <caption>
          {club(teamId)!.name}: {integer.format(pitches)} pitches by {plural(game.pitchers.length, "pitcher")}
        </caption>
        <thead>
          <tr>
            <th scope="col">Pitcher</th><th scope="col">IP</th><th scope="col">H</th><th scope="col">R</th>
            <th scope="col">BB</th><th scope="col">K</th><th scope="col">HR</th>
            <th scope="col">Pitches</th><th scope="col" className="wide">Strikes</th><th scope="col" className="wide">ERA</th>
          </tr>
        </thead>
        <tbody>
          {game.pitchers.map((row) => (
            <tr key={row.pitcher_id}>
              <th scope="row"><PitcherLink id={row.pitcher_id} name={row.name} />{row.started ? <small>SP</small> : null}</th>
              <td>{innings(row.outs)}</td><td>{row.hits}</td><td>{row.runs}</td>
              <td>{row.walks}</td><td>{row.strikeouts}</td><td>{row.home_runs}</td>
              <td className="key-value">{row.pitches}</td><td className="wide">{row.strikes}</td>
              <td className="wide">{row.era?.toFixed(2) ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function ProbableStarter({starter, teamId}: {starter: Starter | null; teamId: number}) {
  const club = useClubs();
  if (!starter) {
    return (
      <div className="probable">
        <Logo teamId={teamId} size={36} />
        <div><p className="note">{club(teamId)?.name ?? "Opponent"}</p><strong>Starter not announced</strong></div>
      </div>
    );
  }
  return (
    <div className="probable">
      <Portrait pitcherId={starter.pitcher_id} width={48} />
      <div>
        <p className="note">{club(teamId)?.name ?? "Opponent"}</p>
        <strong><PitcherLink id={starter.pitcher_id} name={starter.name} /></strong>
        <p>{restLabel(starter)}</p>
      </div>
      <StartBars starter={starter} />
    </div>
  );
}

/** Pitch counts of the most recent starts, oldest first. */
function StartBars({starter}: {starter: Starter}) {
  const club = useClubs();
  const starts = starter.recent_starts.toReversed();
  if (!starts.length) return null;
  return (
    <ol className="start-bars" aria-label={`${starter.name}, pitches in recent starts`}>
      {starts.map((start, index) => (
        <li key={start.game_pk} title={`${shortDate(start.date)} against ${club(start.opponent_id)?.name}: ${innings(start.outs)} innings`}>
          <span>{start.pitches}</span>
          <i style={{height: `${Math.max(6, (Math.min(start.pitches, 110) / 110) * 40)}px`}} />
          <small>{shortDate(start.date).slice(starts[index - 1]?.date.slice(0, 7) === start.date.slice(0, 7) ? 4 : 0)}</small>
        </li>
      ))}
    </ol>
  );
}

function NextGameCard({game, teamId}: {game: NextGame | null; teamId: number}) {
  const {postseason_end: seasonEnd} = useMeta();
  const club = useClubs();
  const now = useNow();
  if (!game) {
    return (
      <Card title="Next game" className="season-over-card">
        <SeasonOverScene phase={now <= Date.parse(`${seasonEnd}T23:59:59-04:00`) ? "postseason" : "offseason"} />
      </Card>
    );
  }
  const clock = gameClock(game.datetime, now);
  const opponent = club(game.opponent_id);
  return (
    <Card
      title="Next game"
      note={[roundName(game.game_type), dayDate(game.date), localTime(game.datetime)].filter(Boolean).join(" · ")}
      aside={<a className="button" href={gamedayUrl(game.game_pk)} target="_blank" rel="noreferrer">Gameday</a>}
    >
      <p className="matchup">
        <Logo teamId={game.opponent_id} size={32} />
        <strong>{game.is_home ? "vs" : "at"} {opponent?.name ?? game.opponent_name}</strong>
        {clock === "upcoming" ? null : <span className={`status ${clock}`}>{clock === "live" ? "Likely live" : "Likely over"}</span>}
      </p>
      {game.is_rest_day ? <p className="rest-day">No game on {dayDate(game.schedule_date)}.</p> : null}
      <ProbableStarter starter={game.probable} teamId={teamId} />
      <ProbableStarter starter={game.opponent_probable} teamId={game.opponent_id} />
      {opponent ? <a className="more" href={teamHref(opponent.abbreviation)}>See the {opponent.name} bullpen</a> : null}
    </Card>
  );
}

function Rotation({report}: {report: TeamReport}) {
  const upcoming = report.next_game !== null;
  return (
    <Card
      title="Rotation"
      note={upcoming
        ? `Full days off since each active starter's last start, entering ${shortDate(report.as_of_date)}.`
        : "Active starters when the season ended, with their last five starts."}
    >
      {report.rotation.length ? (
        <ul className="rotation">
          {report.rotation.map((starter) => (
            <li key={starter.pitcher_id}>
              <Portrait pitcherId={starter.pitcher_id} width={40} />
              <div>
                <strong><PitcherLink id={starter.pitcher_id} name={starter.name} /></strong>
                {upcoming ? <p>{restLabel(starter)}</p> : null}
                {starter.relief_since_start ? (
                  <p className="note">
                    {integer.format(starter.relief_pitches_since_start)} in relief since, last {shortDate(starter.relief_since_start).replace(" ", "\u00a0")}
                  </p>
                ) : null}
              </div>
              <StartBars starter={starter} />
            </li>
          ))}
        </ul>
      ) : <p className="empty">MLB lists no active starters for this team.</p>}
    </Card>
  );
}

function TrendCard({teamId}: {teamId: number}) {
  const [metric, setMetric] = useState<TrendMetric>("rp");
  return (
    <Card title="Workload trend">
      <Segmented label="Trend" options={TREND_METRICS} value={metric} onChange={setMetric} />
      <Suspense fallback={<p className="empty chart">Loading…</p>}><Trend teamId={teamId} metric={metric} /></Suspense>
    </Card>
  );
}

export function TeamPage({abbreviation}: {abbreviation: string | null}) {
  const {clubs, favorite_team_ids: favorites} = useMeta();
  const club = clubs.find((item) => item.abbreviation.toLowerCase() === abbreviation)
    ?? clubs.find((item) => item.team_id === favorites[0])!;
  const report = useData<TeamReport>(`teams/${club.abbreviation.toLowerCase()}.json`);
  return (
    <>
      <PageHeader title={club.name} aside={<TeamPicker teamId={club.team_id} />}>
        <p className="note">
          {report.wins}–{report.losses}
          {report.next_game ? ` · Entering ${dayDate(report.as_of_date)}` : ` · Season ended ${dayDate(report.as_of_date)}`}
        </p>
      </PageHeader>
      <Card title={report.next_game ? "Bullpen today" : "Bullpen at season's end"} className="glance-card">
        <Glance report={report} />
      </Card>
      <div className="columns">
        <LastGameCard game={report.last_game} teamId={club.team_id} />
        <NextGameCard game={report.next_game} teamId={club.team_id} />
      </div>
      <BullpenBoard board={report.bullpen} />
      <div className="columns">
        <Rotation report={report} />
        <TrendCard teamId={club.team_id} />
      </div>
      <StaffTable staff={report.staff} />
    </>
  );
}
