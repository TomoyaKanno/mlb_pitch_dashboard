import {Fragment, useState} from "react";
import type {BullpenLoad, BullpensReport} from "../contract";
import {Board, BoardSection} from "../components/Board";
import {UpcomingGames} from "../components/Matchup";
import {BULLPEN_DAY, PlateGrid, PlateLegend, type GridRow} from "../components/PlateGrid";
import {Logo, MoreButton, Section, Tabs} from "../components/ui";
import {rankIn} from "../lib/briefing";
import {useClubs, useData, useMeta} from "../lib/data";
import {integer, ordinal, surnames, weekday} from "../lib/format";
import {teamHref} from "../lib/route";
import {trailing} from "../lib/workload";
import css from "./Bullpens.module.css";

type Order = "3" | "5" | "14" | "rested";
const ORDERS: readonly {value: Order; label: string}[] = [
  {value: "3", label: "3 days"},
  {value: "5", label: "5 days"},
  {value: "14", label: "14 days"},
  {value: "rested", label: "Rested arms"},
];
const load = (team: BullpenLoad) => trailing(team.pitches, 3);

function Summary({teams}: {teams: readonly BullpenLoad[]}) {
  const {favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  const name = (team: BullpenLoad) => <a href={teamHref(club(team.team_id)!.abbreviation)}>{club(team.team_id)!.nickname}</a>;
  const loads = teams.map(load);
  const ranked = teams.toSorted((a, b) => load(b) - load(a));
  const [most, least] = [ranked[0]!, ranked.at(-1)!];
  const mine = teams.filter((team) => favorites.includes(team.team_id) && team !== most && team !== least)
    .toSorted((a, b) => favorites.indexOf(a.team_id) - favorites.indexOf(b.team_id));
  const used = most.next_game ? "have used" : "used";
  return (
    <>
      {most.next_game ? "" : "At the end of their own seasons, "}{most.next_game ? "The" : "the"} {name(most)} {used} their bullpen most,
      throwing {integer.format(load(most))} relief pitches in three days. The {name(least)} {most.next_game ? "are" : "were"} at the other end, with {integer.format(load(least))}.
      {mine.length ? <> {mine.map((team, index) => (
        <Fragment key={team.team_id}>
          {index === 0 ? "The " : index === mine.length - 1 ? " and the " : ", the "}{name(team)} {index ? "" : most.next_game ? "rank " : "ranked "}{ordinal(rankIn(loads, load(team)))}
        </Fragment>
      ))}.</> : null}
    </>
  );
}

function LeagueGrid({teams, order}: {teams: readonly BullpenLoad[]; order: Order}) {
  const {favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  // Clubs still playing share one calendar; afterwards each keeps its own last days.
  const shared = new Set(teams.map((team) => team.as_of_date)).size === 1;
  const {dates} = teams[0]!;
  const row = (team: BullpenLoad): GridRow => {
    const {abbreviation, nickname} = club(team.team_id)!;
    return {
      key: team.team_id,
      head: (
        <a href={teamHref(abbreviation)} className={favorites.includes(team.team_id) ? css.favorite : undefined}>
          <span className={css.team}>
            <span className={css.long}><Logo teamId={team.team_id} size={22} on="board" /></span>
            <span className={css.long}>{nickname}</span><span className={css.short}>{abbreviation}</span>
          </span>
        </a>
      ),
      values: team.pitches, games: team.games,
      totals: [load(team), trailing(team.pitches, 5), trailing(team.pitches, 14), team.glance.idle.length],
    };
  };
  return (
    <PlateGrid
      label="Relief pitches by each team on each of the last 14 days, and how many of its relievers have not pitched in three days"
      dates={dates} headings={shared ? undefined : dates.map((_, index) => String(dates.length - index))}
      totals={["3 day", "5 day", "14 day", "Rested"]} keep={ORDERS.findIndex((item) => item.value === order)}
      scale={BULLPEN_DAY} narrow groups={[{rows: teams.map(row)}]}
    />
  );
}

/** Favorite teams first, then everyone by name. */
function Arms({teams}: {teams: readonly BullpenLoad[]}) {
  const {favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  const [all, setAll] = useState(false);
  const mine = favorites.flatMap((id) => teams.find((team) => team.team_id === id) ?? []);
  const others = teams.filter((team) => !favorites.includes(team.team_id))
    .toSorted((a, b) => club(a.team_id)!.nickname.localeCompare(club(b.team_id)!.nickname));
  const names = (people: readonly string[]) => (
    people.length ? <dd><b>{people.length}</b> {[...surnames(people).values()].join(", ")}</dd> : <dd className={css.none}>No one</dd>
  );
  return (
    <>
      <ul className={css.arms}>
        {(all || !mine.length ? [...mine, ...others] : mine).map(({team_id: id, glance, dates, next_game: next}) => (
          <li key={id}>
            <h3><a href={teamHref(club(id)!.abbreviation)}><Logo teamId={id} size={24} />{club(id)!.nickname}</a></h3>
            <dl>
              <div><dt>{next ? `Pitched ${weekday(dates.at(-1)!)}` : "Pitched the last day"}</dt>{names(glance.last_day)}</div>
              <div><dt>Two days in a row</dt>{names(glance.back_to_back)}</div>
              <div><dt>Not in three days</dt>{names(glance.idle)}</div>
            </dl>
          </li>
        ))}
      </ul>
      {mine.length && others.length ? (
        <MoreButton onClick={() => setAll(!all)}>{all ? "Show only my teams" : `Show all ${teams.length} teams`}</MoreButton>
      ) : null}
    </>
  );
}

export function BullpensPage() {
  const {teams} = useData<BullpensReport>("bullpens.json");
  const [order, setOrder] = useState<Order>("3");
  const value = (team: BullpenLoad) => (order === "rested" ? team.glance.idle.length : trailing(team.pitches, Number(order)));
  const ranked = teams.toSorted((a, b) => value(b) - value(a) || load(b) - load(a));
  const playing = ranked.filter((team) => team.next_game);
  const finished = ranked.filter((team) => !team.next_game);
  const main = playing.length ? playing : finished;
  const ownDays = "The columns count down the last 14 days of each team's own season.";
  return (
    <>
      <Board title="Bullpens" say={<Summary teams={main} />}>
        <div className={css.controls}><Tabs label="Sort by" options={ORDERS} value={order} onChange={setOrder} /></div>
        <BoardSection note={playing.length ? undefined : ownDays}>
          <LeagueGrid teams={main} order={order} />
          <PlateLegend scale={BULLPEN_DAY} />
        </BoardSection>
        {playing.length && finished.length ? (
          <BoardSection title="Season over" note={ownDays}><LeagueGrid teams={finished} order={order} /></BoardSection>
        ) : null}
      </Board>
      {playing.length ? (
        <Section title="Next games" note="Relief pitches by both bullpens over the last three days, away on the left and home on the right.">
          <UpcomingGames teams={playing} />
        </Section>
      ) : null}
      <Section title="Who has pitched" note="Active relievers on each team's depth chart. Openers count as relief, and planned bulk pitchers count as starters.">
        <Arms teams={main} />
      </Section>
    </>
  );
}
