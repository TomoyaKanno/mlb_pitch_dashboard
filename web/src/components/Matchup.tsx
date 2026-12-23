import type {BullpenLoad, LeagueRank} from "../contract";
import {standing} from "../lib/briefing";
import {useClubs, useMeta} from "../lib/data";
import {capitalize, fullDate, localTime} from "../lib/format";
import {teamHref} from "../lib/route";
import {trailing} from "../lib/workload";
import css from "./Matchup.module.css";
import {Logo} from "./ui";

/** A bullpen that throws more than this in three days fills its bar. */
const FULL_BAR = 320;
const share = (pitches: number) => Math.min(100, (pitches / FULL_BAR) * 100);

interface Side {
  teamId: number;
  name: string;
  rank: LeagueRank;
}

/** The two bullpens meeting next, by what each threw in the last three days. */
export function BullpenPair({mine, theirs}: {mine: Side; theirs: Side}) {
  return (
    <dl className={css.pair}>
      {[mine, theirs].map(({teamId, name, rank}) => (
        <div key={name} style={{display: "contents"}}>
          <dt><Logo teamId={teamId} size={22} />{name}</dt>
          <dd>
            <span className={`${css.bar} ${rank === mine.rank ? css.mine : ""}`} style={{width: `${share(rank.pitches)}%`}} />
            <b>{rank.pitches}</b>
            <small>{capitalize(standing(rank))}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Every upcoming game with its two bullpens back to back. */
export function UpcomingGames({teams}: {teams: readonly BullpenLoad[]}) {
  const {favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  const loads = new Map(teams.map((team) => [team.team_id, trailing(team.pitches, 3)]));
  // A game appears once, from the home side, when both opponents play it next.
  const games = teams.flatMap((team) => (
    team.next_game?.is_home && teams.some((other) => other.next_game?.game_pk === team.next_game!.game_pk && other !== team)
      ? [{...team.next_game, home: team.team_id}] : []
  )).toSorted((a, b) => a.datetime.localeCompare(b.datetime));
  const side = (id: number, left: boolean) => (
    <span className={`${css.side} ${left ? css.left : ""}`}>
      <span className={`${css.bar} ${favorites.includes(id) ? css.mine : ""}`} style={{width: `calc(${share(loads.get(id)!)}% * .78)`}} />
      <b>{loads.get(id)}</b>
    </span>
  );
  const name = (id: number, away: boolean) => {
    const {abbreviation, nickname} = club(id)!;
    return (
      <a href={teamHref(abbreviation)} className={away ? css.away : undefined}>
        {away ? null : <Logo teamId={id} size={24} />}
        <span className={css.long}>{nickname}</span><span className={css.short}>{abbreviation}</span>
        {away ? <Logo teamId={id} size={24} /> : null}
      </a>
    );
  };
  return [...Map.groupBy(games, (game) => game.date)].map(([date, played]) => (
    <div key={date} className={css.day}>
      <h3>{fullDate(date)}</h3>
      <ul className={css.games}>
        {played.map((game) => (
          <li key={game.game_pk}>
            {name(game.opponent_id, true)}{side(game.opponent_id, true)}
            <span className={css.post} />
            {side(game.home, false)}{name(game.home, false)}
            <time dateTime={game.datetime}>{localTime(game.datetime)}</time>
          </li>
        ))}
      </ul>
    </div>
  ));
}
