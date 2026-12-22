import {useDeferredValue, useMemo, useState} from "react";
import type {PitcherRow, PitchersReport} from "../contract";
import {ClubTag, PageHeader, PitcherLink, Segmented} from "../components/ui";
import {useData, useMeta} from "../lib/data";
import {era, innings, integer, pitchesPerInning, plural, strikeRate} from "../lib/format";

type RoleFilter = "all" | "sp" | "rp";
const ROLES: readonly {value: RoleFilter; label: string}[] = [
  {value: "all", label: "All"},
  {value: "sp", label: "Starters"},
  {value: "rp", label: "Relievers"},
];

type Column = {
  key: string;
  label: string;
  className?: string;
  /** Larger sorts first, except where a smaller number is the better one. */
  sort: (row: PitcherRow) => number;
  ascending?: boolean;
  render: (row: PitcherRow) => string | number;
};
const rate = (top: number, bottom: number) => (bottom ? top / bottom : Number.NaN);
const COLUMNS: readonly Column[] = [
  {key: "pitches", label: "Pitches", className: "key-value", sort: (row) => row.pitches, render: (row) => integer.format(row.pitches)},
  {key: "games", label: "Games", sort: (row) => row.games, render: (row) => row.games},
  {key: "starts", label: "Starts", className: "wide", sort: (row) => row.starts, render: (row) => row.starts},
  {key: "innings", label: "IP", sort: (row) => row.outs, render: (row) => innings(row.outs)},
  {key: "per-inning", label: "Per inning", className: "wide", ascending: true, sort: (row) => rate(row.pitches, row.outs), render: pitchesPerInning},
  {key: "strikes", label: "Strikes", className: "medium", sort: (row) => rate(row.strikes, row.pitches), render: strikeRate},
  {key: "strikeouts", label: "K", className: "medium", sort: (row) => row.strikeouts, render: (row) => row.strikeouts},
  {key: "walks", label: "BB", className: "medium", sort: (row) => row.walks, render: (row) => row.walks},
  {key: "era", label: "ERA", ascending: true, sort: (row) => rate(row.earned_runs, row.outs), render: era},
  {key: "postseason", label: "Postseason", className: "wide", sort: (row) => row.postseason_pitches, render: (row) => (row.postseason_pitches ? integer.format(row.postseason_pitches) : "—")},
];
const PAGE_SIZE = 50;
const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function PitchersPage() {
  const {pitchers} = useData<PitchersReport>("pitchers.json");
  const {clubs, season} = useMeta();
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
        && (role === "all" || (role === "sp") === (row.adjusted_sp > row.adjusted_rp))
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

  return (
    <>
      <PageHeader title="Pitchers">
        <p className="note">Everyone who has thrown a pitch in {season}. Totals cover the regular season with every team.</p>
      </PageHeader>
      <section className="card">
        <div className="controls">
          <input
            type="search" placeholder="Find a pitcher" aria-label="Find a pitcher" autoComplete="off"
            value={search} onChange={(event) => { setSearch(event.target.value); setShown(PAGE_SIZE); }}
          />
          <Segmented label="Role" options={ROLES} value={role} onChange={(value) => { setRole(value); setShown(PAGE_SIZE); }} />
          <select aria-label="Team" value={team} onChange={(event) => { setTeam(Number(event.target.value)); setShown(PAGE_SIZE); }}>
            <option value={0}>All teams</option>
            {clubs.map((club) => <option key={club.team_id} value={club.team_id}>{club.name}</option>)}
          </select>
          <select aria-label="Minimum pitches" value={minimum} onChange={(event) => setMinimum(Number(event.target.value))}>
            {[0, 250, 500, 1000, 2000].map((value) => (
              <option key={value} value={value}>{value ? `At least ${integer.format(value)} pitches` : "Any workload"}</option>
            ))}
          </select>
        </div>
        <table className="data pitchers">
          <caption>{plural(rows.length, "pitcher")}</caption>
          <thead>
            <tr>
              <th scope="col">Pitcher</th>
              {COLUMNS.map((column) => {
                const active = column.key === sort.key;
                const ascending = Boolean(column.ascending) !== sort.reversed;
                return (
                  <th
                    key={column.key} scope="col" className={column.className === "key-value" ? undefined : column.className}
                    aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}
                  >
                    <button type="button" onClick={() => setSort({key: column.key, reversed: active && !sort.reversed})}>
                      {column.label}{active ? <span aria-hidden="true">{ascending ? " ↑" : " ↓"}</span> : null}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((row) => (
              <tr key={row.pitcher_id}>
                <th scope="row"><ClubTag teamId={row.team_id} /><PitcherLink id={row.pitcher_id} name={row.name} /></th>
                {COLUMNS.map((column) => <td key={column.key} className={column.className}>{column.render(row)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 ? <p className="empty">No pitchers match. Try a shorter name or fewer filters.</p> : null}
        {rows.length > shown ? (
          <button type="button" className="more" onClick={() => setShown(shown + PAGE_SIZE)}>
            Show {Math.min(PAGE_SIZE, rows.length - shown)} more
          </button>
        ) : null}
      </section>
    </>
  );
}
