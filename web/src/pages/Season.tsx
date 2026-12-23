import {Fragment, Suspense, useState} from "react";
import type {SeasonReport, TeamSeason} from "../contract";
import {Board, Plates} from "../components/Board";
import {StaffScatter} from "../components/StaffScatter";
import {Trend} from "../components/Trend";
import {Empty, Logo, PitcherLink, Section, table, Tabs} from "../components/ui";
import {useClubs, useData, useMeta, useSeasonFinished} from "../lib/data";
import {boxScoreUrl, decimal, integer, percent, shortDate, signed} from "../lib/format";
import {teamHref} from "../lib/route";
import {deviationBar, framingValue, mean, type Basis, type Framing} from "../lib/workload";
import css from "./Season.module.css";

const FRAMINGS: readonly {value: Framing; label: string}[] = [
  {value: "total", label: "All pitches"},
  {value: "sp", label: "Starters"},
  {value: "rp", label: "Bullpen"},
  {value: "share", label: "Bullpen share"},
  {value: "adjustment", label: "Role changes"},
];
const BASES: readonly {value: Basis; label: string}[] = [
  {value: "adjusted", label: "By job"},
  {value: "official", label: "Official"},
];
const sum = (teams: readonly TeamSeason[], key: "total" | "adjusted_sp" | "adjusted_rp" | "games") => (
  teams.reduce((total, team) => total + team[key], 0)
);

function Summary({teams}: {teams: readonly TeamSeason[]}) {
  const club = useClubs();
  const finished = useSeasonFinished();
  const share = (team: TeamSeason) => team.adjusted_rp / team.total;
  const ranked = teams.toSorted((a, b) => share(b) - share(a));
  const [most, least] = [ranked[0]!, ranked.at(-1)!];
  const name = (team: TeamSeason) => <a href={teamHref(club(team.team_id)!.abbreviation)}>{club(team.team_id)!.nickname}</a>;
  return (
    <>
      Bullpens {finished ? "threw" : "have thrown"} {percent(sum(teams, "adjusted_rp") / sum(teams, "total"))} of all pitches.
      The {name(most)} {finished ? "leaned" : "lean"} on theirs most, at {percent(share(most))}.
      The {name(least)} {finished ? "leaned" : "lean"} on theirs least, at {percent(share(least))}.
    </>
  );
}

function TeamDetail({team, framing, basis}: {team: TeamSeason; framing: Framing; basis: Basis}) {
  const club = useClubs()(team.team_id)!;
  return (
    <>
      <Suspense fallback={<Empty>Loading…</Empty>}>
        <Trend teamId={team.team_id} metric={framing === "adjustment" ? "sp" : framing} basis={basis} />
      </Suspense>
      {team.bulk_to_sp || team.opener_to_rp ? (
        <p>
          Counting by job moves {integer.format(team.bulk_to_sp)} bulk pitches to starters
          and {integer.format(team.opener_to_rp)} opener pitches to the bullpen.
        </p>
      ) : null}
      <p><a href={teamHref(club.abbreviation)}>Open the {club.nickname} page</a></p>
    </>
  );
}

function Ranking({teams}: {teams: readonly TeamSeason[]}) {
  const {favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  const [framing, setFraming] = useState<Framing>("total");
  const [basis, setBasis] = useState<Basis>("adjusted");
  const [perGame, setPerGame] = useState(true);
  const [open, setOpen] = useState<number | null>(null);

  const value = (team: TeamSeason) => framingValue(team, framing, basis, perGame);
  const rows = teams.toSorted((a, b) => value(b) - value(a));
  // Role changes are already a difference; every other framing is compared with MLB.
  const baseline = framing === "adjustment" ? 0 : mean(rows.map(value));
  const largest = Math.max(...rows.map((team) => Math.abs(value(team) - baseline)));
  const number = framing === "share" ? percent : perGame ? decimal : (amount: number) => integer.format(Math.round(amount));
  const difference = framing === "share" ? (amount: number) => decimal(amount * 100) : number;
  return (
    <>
      <div className={css.controls}>
        <Tabs label="Workload" options={FRAMINGS} value={framing} onChange={setFraming} />
        {framing === "sp" || framing === "rp" || framing === "share"
          ? <Tabs label="Count roles" options={BASES} value={basis} onChange={setBasis} /> : null}
        {framing === "share" ? null : (
          <label className={css.toggle}>
            <input type="checkbox" checked={perGame} onChange={(event) => setPerGame(event.target.checked)} />
            Per game
          </label>
        )}
      </div>
      <table className={`${table.base} ${css.ranking}`} data-table="ranking">
        <thead>
          <tr>
            <th scope="col" className={css.team}>Team</th>
            <th scope="col" className={css.value}>{perGame && framing !== "share" ? "Per game" : framing === "share" ? "Share" : "Total"}</th>
            <th scope="col">{framing === "adjustment" ? "Moved to starters" : framing === "share" ? "Points from average" : "From the MLB average"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((team, index) => {
            const deviation = value(team) - baseline;
            const bar = deviationBar(deviation, largest);
            const expanded = open === team.team_id;
            return (
              <Fragment key={team.team_id}>
                <tr className={favorites.includes(team.team_id) ? css.favorite : undefined}>
                  <th scope="row">
                    <button type="button" className={css.row} aria-expanded={expanded} onClick={() => setOpen(expanded ? null : team.team_id)}>
                      <span className={css.rank}>{index + 1}</span><Logo teamId={team.team_id} size={24} /><span>{club(team.team_id)!.nickname}</span>
                    </button>
                  </th>
                  <td className={table.strong}>{framing === "adjustment" ? signed(value(team), number) : number(value(team))}</td>
                  <td>
                    <span className={css.bar}>
                      <span className={css.track} aria-hidden="true">
                        <i className={deviation < 0 ? css.below : undefined} style={{left: `${bar.left}%`, width: `${bar.width}%`}} />
                      </span>
                      <span className={css.difference}>{signed(deviation, difference)}</span>
                    </span>
                  </td>
                </tr>
                {expanded ? (
                  <tr className={css.detail}>
                    <td colSpan={3}><TeamDetail team={team} framing={framing} basis={basis} /></td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

export function SeasonPage() {
  const {teams, complete_games: complete} = useData<SeasonReport>("season.json");
  const {season} = useMeta();
  const club = useClubs();
  return (
    <>
      <Board title={`${season} season`} say={<Summary teams={teams} />}>
        <StaffScatter teams={teams} />
        <Plates spread items={[
          {label: "Pitches", value: integer.format(sum(teams, "total"))},
          {label: "Per team game", value: decimal(sum(teams, "total") / sum(teams, "games"))},
          {label: "By starters", value: decimal(sum(teams, "adjusted_sp") / sum(teams, "games"))},
          {label: "By bullpens", value: decimal(sum(teams, "adjusted_rp") / sum(teams, "games"))},
        ]} />
      </Board>
      <Section title="Every staff, ranked" note="Regular-season pitches. Choose a team to see how its load has moved.">
        <Ranking teams={teams} />
      </Section>
      {complete.length ? (
        <Section title={complete.length === 1 ? "One complete game" : `${complete.length} complete games`} note="Starts where nobody else threw a pitch.">
          <ul className={css.games}>
            {complete.map((game) => (
              <li key={`${game.game_pk}-${game.team_id}`}>
                <div>
                  <PitcherLink id={game.pitcher_id}>{game.name}</PitcherLink>{" "}
                  <span>{club(game.team_id)!.nickname}, <a href={boxScoreUrl(game.game_pk)} target="_blank" rel="noreferrer">{shortDate(game.date)}</a></span>
                </div>
                <b>{game.pitches}</b>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
