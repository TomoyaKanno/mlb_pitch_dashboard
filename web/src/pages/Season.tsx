import {Fragment, Suspense, useState} from "react";
import type {SeasonReport, TeamSeason} from "../contract";
import {Trend} from "../components/Trend";
import {ClubTag, PageHeader, Segmented, Tiles} from "../components/ui";
import {useClubs, useData, useMeta} from "../lib/data";
import {decimal, integer, percent, shortDate, signed} from "../lib/format";
import {teamHref} from "../lib/route";
import {deviationBar, framingValue, mean, type Basis, type Framing} from "../lib/workload";

const FRAMINGS: readonly {value: Framing; label: string}[] = [
  {value: "total", label: "All pitches"},
  {value: "sp", label: "Starters"},
  {value: "rp", label: "Bullpen"},
  {value: "share", label: "Bullpen share"},
  {value: "adjustment", label: "Role adjustment"},
];
const BASES: readonly {value: Basis; label: string}[] = [
  {value: "adjusted", label: "Role-adjusted"},
  {value: "official", label: "Official"},
];

function TeamDetail({team, report, framing, basis}: {
  team: TeamSeason; report: SeasonReport; framing: Framing; basis: Basis;
}) {
  const club = useClubs()(team.team_id)!;
  const complete = report.complete_games.filter((game) => game.team_id === team.team_id);
  return (
    <div className="team-detail">
      <Suspense fallback={<p className="empty chart">Loading…</p>}>
        <Trend teamId={team.team_id} metric={framing === "adjustment" ? "sp" : framing} basis={basis} />
      </Suspense>
      <p>
        {complete.length
          ? `Complete games: ${complete.map((game) => `${game.name} (${shortDate(game.date)}, ${game.pitches})`).join(", ")}.`
          : "No complete games."}
        {team.bulk_to_sp || team.opener_to_rp
          ? ` Role adjustment moves ${integer.format(team.bulk_to_sp)} bulk pitches to starters and ${integer.format(team.opener_to_rp)} opener pitches to the bullpen.`
          : ""}
      </p>
      <a className="more" href={teamHref(club.abbreviation)}>Open the {club.name} page</a>
    </div>
  );
}

export function SeasonPage() {
  const report = useData<SeasonReport>("season.json");
  const {season, favorite_team_ids: favorites} = useMeta();
  const [framing, setFraming] = useState<Framing>("total");
  const [basis, setBasis] = useState<Basis>("adjusted");
  const [perGame, setPerGame] = useState(true);
  const [open, setOpen] = useState<number | null>(null);

  const value = (team: TeamSeason) => framingValue(team, framing, basis, perGame);
  const rows = report.teams.toSorted((a, b) => value(b) - value(a));
  // Role adjustment is already a difference; every other framing is compared with MLB.
  const baseline = framing === "adjustment" ? 0 : mean(rows.map(value));
  const largest = Math.max(...rows.map((team) => Math.abs(value(team) - baseline)));
  const number = framing === "share" ? percent : perGame ? decimal : (amount: number) => integer.format(Math.round(amount));
  const difference = framing === "share" ? (amount: number) => `${decimal(amount * 100)} pts` : number;

  const sum = (key: "total" | "adjusted_sp" | "games") => report.teams.reduce((total, team) => total + team[key], 0);
  return (
    <>
      <PageHeader title={`${season} season`}>
        <p className="note">Regular-season pitch workload for all 30 teams.</p>
      </PageHeader>
      <Tiles
        items={[
          {label: "Pitches thrown", value: integer.format(sum("total"))},
          {label: "Per team game", value: decimal(sum("total") / sum("games"))},
          {label: "Thrown by starters", value: percent(sum("adjusted_sp") / sum("total"))},
          {label: "Complete games", value: report.complete_games.length},
        ]}
      />
      <section className="card">
        <div className="controls">
          <Segmented label="Workload" options={FRAMINGS} value={framing} onChange={setFraming} />
          {framing === "sp" || framing === "rp" || framing === "share"
            ? <Segmented label="Role basis" options={BASES} value={basis} onChange={setBasis} /> : null}
          {framing === "share" ? null : (
            <label className="check">
              <input type="checkbox" checked={perGame} onChange={(event) => setPerGame(event.target.checked)} />
              Per game
            </label>
          )}
        </div>
        <table className="data ranking">
          <thead>
            <tr>
              <th scope="col">Team</th>
              <th scope="col">{FRAMINGS.find((item) => item.value === framing)!.label}</th>
              <th scope="col">{framing === "adjustment" ? "Pitches moved to starters" : "Against the MLB average"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((team, index) => {
              const deviation = value(team) - baseline;
              const bar = deviationBar(deviation, largest);
              const expanded = open === team.team_id;
              return (
                <Fragment key={team.team_id}>
                  <tr className={favorites.includes(team.team_id) ? "favorite" : undefined}>
                    <th scope="row">
                      <button type="button" className="row-toggle" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : team.team_id)}>
                        <span className="rank">{index + 1}</span>
                        <ClubTag teamId={team.team_id} long />
                      </button>
                    </th>
                    <td className="key-value">{framing === "adjustment" ? signed(value(team), number) : number(value(team))}</td>
                    <td>
                      <span className="deviation">
                        <span className="track" aria-hidden="true">
                          <i className={deviation < 0 ? "below" : undefined} style={{left: `${bar.left}%`, width: `${bar.width}%`}} />
                        </span>
                        <span>{signed(deviation, difference)}</span>
                      </span>
                    </td>
                  </tr>
                  {expanded ? (
                    <tr className="detail">
                      <td colSpan={3}><TeamDetail team={team} report={report} framing={framing} basis={basis} /></td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        <p className="note">Choose a team to see its 14-day trend against MLB.</p>
      </section>
    </>
  );
}
