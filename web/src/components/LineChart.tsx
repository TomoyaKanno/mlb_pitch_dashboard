import {useState, type PointerEvent, type ReactNode} from "react";
import {useWidth} from "../lib/size";
import {rangeTicks, type BandPoint, type Point} from "../lib/workload";
import css from "./LineChart.module.css";

export interface Line {
  name: string;
  points: readonly Point[];
  style: "main" | "reference";
}

const MARGIN = {top: 12, right: 12, bottom: 26, left: 44};

/** Nearest point at or before the pointer, falling back to the first. */
function pointAt(points: readonly Point[], x: number): Point | undefined {
  return points.findLast((point) => point.x <= x) ?? points[0];
}

/** A responsive line chart: text stays one size because the SVG is drawn at its real width. */
export function LineChart({
  label, lines, band, xTicks, formatY, tooltip, height = 270, fromZero = false,
}: {
  label: string;
  lines: readonly Line[];
  band?: readonly BandPoint[];
  xTicks: readonly {x: number; label: string}[];
  formatY: (value: number) => string;
  tooltip: (x: number, values: readonly {name: string; y: number}[]) => ReactNode;
  height?: number;
  fromZero?: boolean;
}) {
  const [wrapRef, width] = useWidth<HTMLDivElement>();
  const [hoverX, setHoverX] = useState<number | null>(null);

  const points = lines.flatMap((line) => line.points);
  const xs = points.map((point) => point.x);
  const ys = [...points.map((point) => point.y), ...(band ?? []).map((point) => point.high), ...(fromZero ? [0] : [])];
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const yTicks = rangeTicks(Math.min(...ys), Math.max(...ys));
  const [y0, y1] = [yTicks[0]!, yTicks[yTicks.length - 1]!];
  const plot = {width: width - MARGIN.left - MARGIN.right, height: height - MARGIN.top - MARGIN.bottom};
  const px = (x: number) => MARGIN.left + ((x - x0) / (x1 - x0 || 1)) * plot.width;
  const py = (y: number) => MARGIN.top + plot.height - ((y - y0) / (y1 - y0 || 1)) * plot.height;
  const path = (series: readonly Point[]) => (
    series.map((point, index) => `${index ? "L" : "M"}${px(point.x).toFixed(1)} ${py(point.y).toFixed(1)}`).join("")
  );

  function follow(event: PointerEvent<SVGSVGElement>) {
    const left = event.currentTarget.getBoundingClientRect().left;
    const x = x0 + ((event.clientX - left - MARGIN.left) / plot.width) * (x1 - x0);
    const nearest = lines[0]!.points.reduce(
      (best, point) => (Math.abs(point.x - x) < Math.abs(best - x) ? point.x : best), lines[0]!.points[0]!.x,
    );
    setHoverX(nearest);
  }

  const values = hoverX == null ? [] : lines.flatMap((line) => {
    const point = pointAt(line.points.filter((item) => item.x <= hoverX), hoverX);
    return point ? [{name: line.name, y: point.y, style: line.style}] : [];
  });

  return (
    <div className={css.chart} ref={wrapRef} style={{height}}>
      {width > 0 && points.length > 0 ? (
        <svg
          width={width} height={height} role="img" aria-label={label}
          onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setHoverX(null)}
        >
          {yTicks.map((tick) => (
            <g key={tick}>
              <line className={css.grid} x1={MARGIN.left} x2={width - MARGIN.right} y1={py(tick)} y2={py(tick)} />
              <text x={MARGIN.left - 8} y={py(tick)} textAnchor="end" dominantBaseline="middle">{formatY(tick)}</text>
            </g>
          ))}
          {xTicks.map((tick) => (
            <text key={tick.label} x={px(tick.x)} y={height - 8} textAnchor="middle">{tick.label}</text>
          ))}
          {band ? (
            <path
              className={css.band}
              d={`${path(band.map((point) => ({x: point.x, y: point.high})))}${
                path(band.toReversed().map((point) => ({x: point.x, y: point.low}))).replace("M", "L")}Z`}
            />
          ) : null}
          {lines.toReversed().map((line) => (
            <path key={line.name} className={`${css.line} ${css[line.style]}`} d={path(line.points)} />
          ))}
          {hoverX == null ? null : (
            <>
              <line className={css.guide} x1={px(hoverX)} x2={px(hoverX)} y1={MARGIN.top} y2={MARGIN.top + plot.height} />
              {values.map((value) => (
                <circle key={value.name} className={`${css.dot} ${css[value.style]}`} cx={px(hoverX)} cy={py(value.y)} r={4} />
              ))}
            </>
          )}
        </svg>
      ) : null}
      {hoverX == null ? null : (
        <div
          className={css.tooltip} role="status"
          style={px(hoverX) < width / 2 ? {left: px(hoverX) + 10} : {right: width - px(hoverX) + 10}}
        >
          {tooltip(hoverX, values)}
        </div>
      )}
    </div>
  );
}

/** One label per month, centered on the part of the month the chart covers. */
export function monthTicks(firstDay: number, lastDay: number): {x: number; label: string}[] {
  const name = new Intl.DateTimeFormat("en-US", {month: "short", timeZone: "UTC"});
  const day = (date: Date) => date.getTime() / 86_400_000;
  const ticks: {x: number; label: string}[] = [];
  const cursor = new Date(firstDay * 86_400_000);
  cursor.setUTCDate(1);
  while (day(cursor) <= lastDay) {
    const start = Math.max(day(cursor), firstDay);
    const label = name.format(cursor);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    const end = Math.min(day(cursor) - 1, lastDay);
    if (end - start >= 9) ticks.push({x: (start + end) / 2, label});
  }
  return ticks;
}

export function ChartKeys({items}: {items: readonly {label: string; style: "main" | "reference" | "band"}[]}) {
  const mark = {main: "", reference: css.keyReference, band: css.keyBand};
  return (
    <p className={css.keys}>
      {items.map((item) => <span key={item.label} className={`${css.key} ${mark[item.style]}`}>{item.label}</span>)}
    </p>
  );
}
