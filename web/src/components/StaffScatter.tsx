import {useState} from "react";
import type {TeamSeason} from "../contract";
import {useClubs, useMeta} from "../lib/data";
import {decimal} from "../lib/format";
import {teamHref} from "../lib/route";
import {useWidth} from "../lib/size";
import {spread} from "../lib/spread";
import {rangeTicks} from "../lib/workload";
import css from "./StaffScatter.module.css";

const PLATE = {width: 31, height: 20};
const TOTAL_LABEL = {width: 52, height: 16};
const MARGIN = {top: 40, right: 8, bottom: 46, left: 34};

/**
 * Who does the pitching: starters across, bullpen up. Teams on the same
 * diagonal throw the same number of pitches a game.
 */
export function StaffScatter({teams}: {teams: readonly TeamSeason[]}) {
  const {favorite_team_ids: favorites} = useMeta();
  const club = useClubs();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [picked, setPicked] = useState<number | null>(null);
  const points = teams.map((team) => ({id: team.team_id, sp: team.adjusted_sp / team.games, rp: team.adjusted_rp / team.games}));
  const range = (values: number[]) => {
    const [low, high] = [Math.min(...values), Math.max(...values)];
    const pad = (high - low) * 0.07 || 1;
    return [low - pad, high + pad] as const;
  };
  const [x0, x1] = range(points.map((point) => point.sp));
  const [y0, y1] = range(points.map((point) => point.rp));
  const height = Math.min(520, Math.max(330, width * 0.5));
  const plot = {width: width - MARGIN.left - MARGIN.right, height: height - MARGIN.top - MARGIN.bottom};
  const px = (sp: number) => ((sp - x0) / (x1 - x0)) * plot.width;
  const py = (rp: number) => plot.height - ((rp - y0) / (y1 - y0)) * plot.height;
  const places = spread(points.map((point) => ({x: px(point.sp), y: py(point.rp)})), PLATE.width + 2, PLATE.height + 2, plot);
  const inside = (ticks: number[], low: number, high: number) => ticks.filter((tick) => tick > low && tick < high);
  const everyone = points.map((point) => point.sp + point.rp);
  const [fewest, most] = [Math.min(...everyone), Math.max(...everyone)];
  const totals = inside(rangeTicks(fewest, most, 3), fewest, most);
  const shown = points.find((point) => point.id === picked);
  // Later marks sit on top, so favorites and the picked club come last.
  const order = points.map((_, index) => index).toSorted((a, b) => (
    Number(favorites.includes(points[a]!.id)) - Number(favorites.includes(points[b]!.id))
  ));
  return (
    <div className={css.wrap} ref={ref}>
      {width ? (
        <svg width={width} height={height} role="group" aria-label="Pitches a game from starters and from the bullpen, by team">
          <g transform={`translate(${MARGIN.left} ${MARGIN.top})`}>
            {totals.map((total) => {
              // Where the line of equal totals enters and leaves the plot.
              const [left, right] = [Math.max(x0, total - y1), Math.min(x1, total - y0)];
              // Name the line at an end that no plate covers, if it has one.
              const label = [
                {x: px(left) + 30, y: py(total - left) + 12},
                {x: px(right) - 30, y: py(total - right) - 14},
              ].find((end) => places.every((place) => (
                Math.abs(place.x - end.x) > (PLATE.width + TOTAL_LABEL.width) / 2 || Math.abs(place.y - end.y) > (PLATE.height + TOTAL_LABEL.height) / 2
              )));
              return (
                <g key={total}>
                  <line className={css.total} x1={px(left)} y1={py(total - left)} x2={px(right)} y2={py(total - right)} />
                  {label ? <text x={label.x} y={label.y + 5} textAnchor="middle">{total} in all</text> : null}
                </g>
              );
            })}
            <path className={css.frame} d={`M0 0V${plot.height}H${plot.width}`} />
            {inside(rangeTicks(x0, x1, width < 600 ? 4 : 6), x0, x1).map((tick) => (
              <text key={tick} x={px(tick)} y={plot.height + 18} textAnchor="middle">{tick}</text>
            ))}
            {inside(rangeTicks(y0, y1, 5), y0, y1).map((tick) => (
              <text key={tick} x={-8} y={py(tick) + 5} textAnchor="end">{tick}</text>
            ))}
            <text x={plot.width} y={plot.height + 38} textAnchor="end">Starters' pitches a game</text>
            <text x={-MARGIN.left} y={-22}>Bullpen pitches a game</text>
            {order.map((index) => {
              const point = points[index]!, place = places[index]!, {abbreviation, nickname} = club(point.id)!;
              const pick = () => setPicked(point.id);
              return (
                <a
                  key={point.id} href={teamHref(abbreviation)} className={`${css.club} ${favorites.includes(point.id) ? css.favorite : ""}`}
                  aria-label={`${abbreviation}, ${nickname}: ${decimal(point.sp)} from starters, ${decimal(point.rp)} from the bullpen`}
                  onPointerEnter={pick} onFocus={pick}
                >
                  <line className={css.tie} x1={px(point.sp)} y1={py(point.rp)} x2={place.x} y2={place.y} />
                  <rect x={place.x - PLATE.width / 2} y={place.y - PLATE.height / 2} width={PLATE.width} height={PLATE.height} />
                  <text x={place.x} y={place.y + 6}>{abbreviation}</text>
                </a>
              );
            })}
          </g>
        </svg>
      ) : <div style={{height: 330}} />}
      <p className={css.read}>
        {shown ? (
          <><strong>{club(shown.id)!.nickname}</strong>: {decimal(shown.sp)} pitches a game from starters, {decimal(shown.rp)} from the bullpen, {decimal(shown.sp + shown.rp)} in all.</>
        ) : "Teams on the same dotted line throw the same number of pitches a game."}
      </p>
    </div>
  );
}
