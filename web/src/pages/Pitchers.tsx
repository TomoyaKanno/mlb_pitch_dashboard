import {useDeferredValue, useMemo, useState} from "react";
import type {PitcherRow, PitchersReport} from "../contract";
import {Board} from "../components/Board";
import {Empty, Logo, MoreButton, PitcherLink, table, Tabs} from "../components/ui";
import {useData, useMeta, useSeasonFinished} from "../lib/data";
import {era, innings, integer, pitchesPerInning, plural, strikeRate} from "../lib/format";
import css from "./Pitchers.module.css";

type RoleFilter = "all" | "sp" | "rp";
const ROLES: readonly {value: RoleFilter; label: string}[] = [
  {value: "all", label: "Everyone"},
  {value: "sp", label: "Starters"},
  {value: "rp", label: "Relievers"},
];
const isStarter = (row: PitcherRow) => row.adjusted_sp > row.adjusted_rp;

type Column = {
  key: string;
  label: string;
  className?: string;
  sort: (row: PitcherRow) => number;
  /** Larger sorts first, except where a smaller number is the better one. */
  ascending?: boolean;
  render: (row: PitcherRow) => string | number;
};
const rate = (top: number, bottom: number) => (bottom ? top / bottom : Number.NaN);
const COLUMNS: readonly Column[] = [
  {key: "pitches", label: "Pitches", className: table.strong, sort: (row) => row.pitches, render: (row) => integer.format(row.pitches)},
  {key: "games", label: "Games", sort: (row) => row.games, render: (row) => row.games},
  {key: "starts", label: "Starts", className: table.wide, sort: (row) => row.starts, render: (row) => row.starts},
  {key: "innings", label: "IP", sort: (row) => row.outs, render: (row) => innings(row.outs)},
  {key: "per-inning", label: "Per inning", className: table.wide, ascending: true, sort: (row) => rate(row.pitches, row.outs), render: pitchesPerInning},
  {key: "strikes", label: "Strikes", className: table.medium, sort: (row) => rate(row.strikes, row.pitches), render: strikeRate},
  {key: "strikeouts", label: "K", className: table.medium, sort: (row) => row.strikeouts, render: (row) => row.strikeouts},
  {key: "walks", label: "BB", className: table.medium, sort: (row) => row.walks, render: (row) => row.walks},
  {key: "era", label: "ERA", ascending: true, sort: (row) => rate(row.earned_runs, row.outs), render: era},
  {key: "postseason", label: "Postseason", className: table.wide, sort: (row) => row.postseason_pitches, render: (row) => (row.postseason_pitches ? integer.format(row.postseason_pitches) : "–")},
];
const PAGE_SIZE = 50;
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Summary({pitchers}: {pitchers: readonly PitcherRow[]}) {
  const {season} = useMeta();
  const finished = useSeasonFinished();
  const busiest = (rows: readonly PitcherRow[]) => rows.reduce<PitcherRow | undefined>((best, row) => (best && best.pitches >= row.pitches ? best : row), undefined);
  const [starter, reliever] = [busiest(pitchers.filter(isStarter)), busiest(pitchers.filter((row) => !isStarter(row)))];
  return (
    <>
      {plural(pitchers.length, "pitcher")} {finished ? "threw" : "have thrown"} in the majors in {season}.
      {starter ? <> <PitcherLink id={starter.pitcher_id}>{starter.name}</PitcherLink> {finished ? "threw" : "has thrown"} the most, {integer.format(starter.pitches)} pitches.</> : null}
      {reliever ? <> <PitcherLink id={reliever.pitcher_id}>{reliever.name}</PitcherLink> {finished ? "led" : "leads"} the relievers with {integer.format(reliever.pitches)}.</> : null}
    </>
  );
}

export function PitchersPage() {
  const {pitchers} = useData<PitchersReport>("pitchers.json");
  const {clubs} = useMeta();
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<RoleFilter>("all");
  const [team, setTeam] = useState(0);
  const [minimum, setMinimum] = useState(0);
  const [sort, setSort] = useState({key: "pitches", reversed: false});
  const [shown, setShown] = useState(PAGE_SIZE);
  const query = fold(useDeferredValue(search).trim());

  const rows = useMemo(() => {
    const column = COLUMNS.find((item) => item.key === sort.key)!;
    const direction = (column.ascending ? 1 : -1) * (sort.reversed ? -1 : 1);
    return pitchers
      .filter((row) => (
        (!query || fold(row.name).includes(query))
        && (role === "all" || (role === "sp") === isStarter(row))
        && (!team || row.team_id === team)
        && row.pitches >= minimum
      ))
      .toSorted((a, b) => {
        const [x, y] = [column.sort(a), column.sort(b)];
        // Rates without a denominator go last in either direction.
        if (Number.isNaN(x) || Number.isNaN(y)) return Number(Number.isNaN(x)) - Number(Number.isNaN(y));
        return direction * (x - y) || b.pitches - a.pitches;
      });
  }, [pitchers, query, role, team, minimum, sort]);

  /** Every change to the filters starts again from the top of the list. */
  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setShown(PAGE_SIZE);
  };
  return (
    <>
      <Board title="Pitchers" say={<Summary pitchers={pitchers} />}>
        <input
          className={css.search} type="search" placeholder="Find a pitcher" aria-label="Find a pitcher"
          autoComplete="off" spellCheck={false} value={search} onChange={(event) => change(setSearch)(event.target.value)}
        />
        <div className={css.filters}>
          <Tabs label="Role" options={ROLES} value={role} onChange={change(setRole)} />
          <div className={css.selects}>
            <select aria-label="Team" value={team} onChange={(event) => change(setTeam)(Number(event.target.value))}>
              <option value={0}>All teams</option>
              {clubs.map((club) => <option key={club.team_id} value={club.team_id}>{club.nickname}</option>)}
            </select>
            <select aria-label="Minimum pitches" value={minimum} onChange={(event) => change(setMinimum)(Number(event.target.value))}>
              {[0, 250, 500, 1000, 2000].map((value) => (
                <option key={value} value={value}>{value ? `${integer.format(value)} pitches or more` : "Any workload"}</option>
              ))}
            </select>
          </div>
        </div>
      </Board>
      <section className={css.results} aria-label="Results">
        <p className={css.count} role="status">{plural(rows.length, "pitcher")}, regular season only.</p>
        <table className={table.base} data-table="pitchers">
          <thead>
            <tr>
              <th scope="col">Pitcher</th>
              {COLUMNS.map((column) => {
                const active = column.key === sort.key;
                const ascending = Boolean(column.ascending) !== sort.reversed;
                return (
                  <th key={column.key} scope="col" className={column.className} aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}>
                    <button
                      type="button" className={active ? `${css.sorted} ${ascending ? css.up : ""}` : undefined}
                      onClick={() => setSort({key: column.key, reversed: active && !sort.reversed})}
                    >
                      {column.label}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((row) => (
              <tr key={row.pitcher_id}>
                <th scope="row"><span className={css.who}><Logo teamId={row.team_id} size={22} /><PitcherLink id={row.pitcher_id}>{row.name}</PitcherLink></span></th>
                {COLUMNS.map((column) => <td key={column.key} className={column.className}>{column.render(row)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <Empty>No pitchers match. Try a shorter name or fewer filters.</Empty> : null}
        {rows.length > shown ? (
          <MoreButton onClick={() => setShown(shown + PAGE_SIZE)}>Show {Math.min(PAGE_SIZE, rows.length - shown)} more</MoreButton>
        ) : null}
      </section>
    </>
  );
}
