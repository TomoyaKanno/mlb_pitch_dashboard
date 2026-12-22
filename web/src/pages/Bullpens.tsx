import {useState} from "react";
import type {BullpenLoad, BullpensReport} from "../contract";
import {Card, ClubTag, DayHeading, HeatCell, HEAVY_BULLPEN_DAY, PageHeader, Segmented} from "../components/ui";
import {useClubs, useData, useMeta} from "../lib/data";
import {dayDate, integer, lastNames, longDate, shortDate} from "../lib/format";
import {teamHref} from "../lib/route";
import {trailing} from "../lib/workload";

const RECENT_DAYS = 7;
/** Smaller screens keep only the last three days. */
const dayClass = (index: number) => (index < RECENT_DAYS - 3 ? "wide" : undefined);
type Order = "3" | "5" | "14" | "idle";
const ORDERS: readonly {value: Order; label: string}[] = [
  {value: "3", label: "Last 3 days"},
  {value: "5", label: "Last 5 days"},
  {value: "14", label: "Last 14 days"},
  {value: "idle", label: "Most rested arms"},
];

function Names({names, of}: {names: readonly string[]; of?: number}) {
  return (
    <td className="arms">
      <strong>{names.length}{of == null ? null : <small> of {of}</small>}</strong>
      <span className="names">{lastNames(names)}</span>
    </td>
  );
}

function LeagueTable({teams}: {teams: readonly BullpenLoad[]}) {
  const {favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  // Clubs still playing share one calendar; afterwards each keeps its own last days.
  const shared = new Set(teams.map((team) => team.as_of_date)).size === 1;
  const upcoming = teams.some((team) => team.next_date);
  return (
    <div className="scroll">
      <table className="data league-bullpens">
        <thead>
          <tr>
            <th scope="col">Team</th>
            {teams[0]!.dates.slice(-RECENT_DAYS).map((date, index) => (
              <th key={date} scope="col" className={dayClass(index)}>
                {shared ? <DayHeading date={date} /> : index === RECENT_DAYS - 1 ? "Last" : `−${RECENT_DAYS - 1 - index}`}
              </th>
            ))}
            <th scope="col">3D</th><th scope="col" className="medium">5D</th><th scope="col" className="medium">14D</th>
            <th scope="col" className="arms">Threw last day</th><th scope="col" className="arms">Threw both last 2</th>
            <th scope="col" className="arms">None in 3 days</th>
            {upcoming ? <th scope="col" className="wide">Next game</th> : null}
          </tr>
        </thead>
        <tbody>
          {teams.map((team) => (
            <tr key={team.team_id} className={favorites.includes(team.team_id) ? "favorite" : undefined}>
              <th scope="row">
                <a href={teamHref(club(team.team_id)!.abbreviation)}><ClubTag teamId={team.team_id} long /></a>
              </th>
              {team.pitches.slice(-RECENT_DAYS).map((pitches, index) => {
                const date = team.dates[team.dates.length - RECENT_DAYS + index]!;
                return (
                  <HeatCell
                    key={date} pitches={pitches} heavy={HEAVY_BULLPEN_DAY} className={dayClass(index)}
                    label={`${club(team.team_id)!.name}, ${longDate(date)}: ${pitches ? `${pitches} relief pitches` : "no relief pitches"}`}
                  />
                );
              })}
              <td className="key-value">{integer.format(trailing(team.pitches, 3))}</td>
              <td className="medium">{integer.format(trailing(team.pitches, 5))}</td>
              <td className="medium">{integer.format(trailing(team.pitches, 14))}</td>
              <Names names={team.glance.last_day} of={team.active_arms} />
              <Names names={team.glance.back_to_back} />
              <Names names={team.glance.idle} />
              {upcoming ? (
                <td className="wide">
                  {team.next_opponent_id && team.next_date ? (
                    <>{team.next_is_home ? "vs" : "at"}{"\u00a0"}{club(team.next_opponent_id)?.abbreviation ?? "TBD"}<span className="names">{shortDate(team.next_date)}</span></>
                  ) : "—"}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BullpensPage() {
  const {teams} = useData<BullpensReport>("bullpens.json");
  const [order, setOrder] = useState<Order>("3");
  const rank = (team: BullpenLoad) => (
    order === "idle" ? team.glance.idle.length : trailing(team.pitches, Number(order))
  );
  const ranked = teams.toSorted((a, b) => rank(b) - rank(a) || trailing(b.pitches, 5) - trailing(a.pitches, 5));
  const playing = ranked.filter((team) => team.next_date);
  const finished = ranked.filter((team) => !team.next_date);
  const sort = <Segmented label="Sort by" options={ORDERS} value={order} onChange={setOrder} />;
  return (
    <>
      <PageHeader title="Bullpens">
        <p className="note">
          {playing.length
            ? `Relief pitches by day for every team${finished.length ? " still playing" : ""}, entering ${dayDate(playing[0]!.as_of_date)}.`
            : "Relief pitches by day for every team, through the last days of its own season."}
        </p>
      </PageHeader>
      <section className="card">
        {sort}
        <LeagueTable teams={playing.length ? playing : finished} />
        <p className="note">
          Openers count as relief and planned bulk pitchers as starters. Names cover active depth-chart relievers.
        </p>
      </section>
      {playing.length && finished.length ? (
        <Card title="Season over" note="The last days of each team that has finished playing.">
          <LeagueTable teams={finished} />
        </Card>
      ) : null}
    </>
  );
}
