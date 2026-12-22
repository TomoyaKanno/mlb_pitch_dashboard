import {useMemo} from "react";
import type {TrendsReport} from "../contract";
import {useClubs, useData} from "../lib/data";
import {decimal, percent, shortDate} from "../lib/format";
import {dayToDate, TREND_DAYS, trendSeries, type Basis, type TrendMetric} from "../lib/workload";
import {LineChart, monthTicks} from "./LineChart";

export const TREND_METRICS: readonly {value: TrendMetric; label: string}[] = [
  {value: "rp", label: "Bullpen"},
  {value: "sp", label: "Starters"},
  {value: "total", label: "All pitches"},
  {value: "share", label: "Bullpen share"},
];

/** A club's trailing workload against the same rate pooled across MLB. */
export function Trend({teamId, metric, basis = "adjusted"}: {teamId: number; metric: TrendMetric; basis?: Basis}) {
  const report = useData<TrendsReport>("trends.json");
  const club = useClubs()(teamId)!;
  const [team, league] = useMemo(() => [
    trendSeries(report, report.teams.filter((row) => row.team_id === teamId), metric, basis),
    trendSeries(report, report.teams, metric, basis),
  ], [report, teamId, metric, basis]);
  if (!team.length) {
    return <p className="empty">The trend starts once {club.name} have {TREND_DAYS} days of games.</p>;
  }
  const format = metric === "share" ? percent : decimal;
  const name = TREND_METRICS.find((item) => item.value === metric)!.label;
  return (
    <figure className="trend">
      <LineChart
        label={`${club.name}: ${name}, trailing ${TREND_DAYS} days, compared with MLB`}
        lines={[
          {name: club.abbreviation, points: team, style: "main"},
          {name: "MLB", points: league, style: "reference"},
        ]}
        xTicks={monthTicks(league[0]!.x, league.at(-1)!.x)}
        formatY={metric === "share" ? (value) => `${Math.round(value * 100)}%` : (value) => String(Math.round(value))}
        tooltip={(x, values) => (
          <>
            <strong>{shortDate(dayToDate(x))}</strong>
            {values.map((value) => <span key={value.name}>{value.name} {format(value.y)}</span>)}
          </>
        )}
      />
      <figcaption>
        <span className="key main">{club.name}</span>
        <span className="key reference">MLB</span>
        <span>
          {metric === "share" ? "Share of pitches thrown by the bullpen" : "Pitches per game"}, trailing {TREND_DAYS} days.
        </span>
      </figcaption>
    </figure>
  );
}
