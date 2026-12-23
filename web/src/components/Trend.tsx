import {useMemo} from "react";
import type {TrendsReport} from "../contract";
import {useClubs, useData} from "../lib/data";
import {decimal, percent, shortDate} from "../lib/format";
import {dayToDate, TREND_DAYS, trendSeries, type Basis, type TrendMetric} from "../lib/workload";
import {ChartKeys, LineChart, monthTicks} from "./LineChart";
import {Empty} from "./ui";
import css from "./Trend.module.css";

export const TREND_METRICS: readonly {value: TrendMetric; label: string}[] = [
  {value: "rp", label: "Bullpen"},
  {value: "sp", label: "Starters"},
  {value: "total", label: "All pitches"},
  {value: "share", label: "Bullpen share"},
];
const SENTENCE: Record<TrendMetric, [subject: string, unit: string]> = {
  rp: ["The bullpen has thrown", "pitches a game"],
  sp: ["Starters have thrown", "pitches a game"],
  total: ["The staff has thrown", "pitches a game"],
  share: ["The bullpen has thrown", "of all pitches"],
};

/** A club's trailing workload against the same rate pooled across MLB. */
export function Trend({teamId, metric, basis = "adjusted"}: {teamId: number; metric: TrendMetric; basis?: Basis}) {
  const report = useData<TrendsReport>("trends.json");
  const club = useClubs()(teamId)!;
  const [team, league] = useMemo(() => [
    trendSeries(report, report.teams.filter((row) => row.team_id === teamId), metric, basis),
    trendSeries(report, report.teams, metric, basis),
  ], [report, teamId, metric, basis]);
  if (!team.length) {
    return <div data-trend="pending"><Empty>The trend starts {TREND_DAYS} days into the season.</Empty></div>;
  }
  const format = metric === "share" ? percent : decimal;
  const latest = team.at(-1)!;
  const average = league.findLast((point) => point.x <= latest.x)!;
  const [subject, unit] = SENTENCE[metric];
  return (
    <figure data-trend="ready">
      <figcaption className={css.caption}>
        {subject} <strong>{format(latest.y)}</strong> {unit} over the 14 days to {shortDate(dayToDate(latest.x))}. The MLB average is {format(average.y)}.
      </figcaption>
      <LineChart
        label={`${club.name}, trailing ${TREND_DAYS} days, compared with MLB: ${TREND_METRICS.find((item) => item.value === metric)!.label}`}
        lines={[
          {name: club.nickname, points: team, style: "main"},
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
      <ChartKeys items={[{label: club.nickname, style: "main"}, {label: "MLB average", style: "reference"}]} />
    </figure>
  );
}
