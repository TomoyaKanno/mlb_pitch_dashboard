import {Fragment, type CSSProperties, type ReactNode} from "react";
import {fullDate} from "../lib/format";
import css from "./PlateGrid.module.css";

/**
 * Plate colors, from light work to heavy: a count takes the last step it
 * reaches. About one outing, start, or bullpen day in ten reaches the lamp.
 */
export interface Scale {
  steps: readonly [number, number, number];
  unit: string;
}
export const RELIEF_OUTING: Scale = {steps: [10, 20, 30], unit: "pitches"};
export const START: Scale = {steps: [75, 90, 100], unit: "pitches"};
export const BULLPEN_DAY: Scale = {steps: [40, 70, 100], unit: "pitches"};

export function tone(value: number, {steps}: Scale): 1 | 2 | 3 | 4 {
  return (1 + steps.filter((step) => value >= step).length) as 1 | 2 | 3 | 4;
}
export const TONES = {1: css.t1, 2: css.t2, 3: css.t3, 4: css.t4};

export function Plate({value, scale, started = false}: {value: number; scale: Scale; started?: boolean}) {
  return (
    <span className={[css.plate, TONES[tone(value, scale)], started ? css.start : "", value >= 100 ? css.three : ""].filter(Boolean).join(" ")}>
      {value}{started ? <span className="sr-only"> as the starter</span> : null}
    </span>
  );
}

export interface GridRow {
  key: number;
  head: ReactNode;
  /** The heading needs narrower letters to fit on a phone. */
  long?: boolean;
  /** Aligned with the grid's dates. */
  values: readonly number[];
  starts?: readonly number[];
  /** Aligned with the grid's dates; a day without a game has no slot. */
  games?: readonly number[];
  totals: readonly ReactNode[];
  /** Drawn as empty outlines, for people who can no longer pitch for the team. */
  away?: boolean;
}

const WEEKDAYS = "SMTWTFS";

export function PlateGrid({
  label, dates, headings, totals, keep = 0, groups, scale, narrow = false,
}: {
  label: string;
  dates: readonly string[];
  /** Replaces calendar headings when rows do not share the same dates. */
  headings?: readonly string[];
  totals: readonly string[];
  /** Position of the total that stands out, and the only one shown on phones. */
  keep?: number;
  groups: readonly {title?: string; rows: readonly GridRow[]}[];
  scale: Scale;
  /** Three-letter row headings on phones. */
  narrow?: boolean;
}) {
  const totalClass = (index: number) => `${css.total} ${index === keep ? "" : css.minor}`;
  return (
    <table className={`${css.grid} ${narrow ? css.narrow : ""}`}>
      <caption className="sr-only">{label}</caption>
      <thead>
        <tr>
          <td className={css.name} />
          {dates.map((date, index) => (
            headings
              ? <th key={date} scope="col">{headings[index]}</th>
              : (
                <th key={date} scope="col" aria-label={fullDate(date)}>
                  {WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]}<span>{Number(date.slice(8))}</span>
                </th>
              )
          ))}
          {totals.map((title, index) => <th key={title} scope="col" className={totalClass(index)}>{title}</th>)}
        </tr>
      </thead>
      <tbody>
        {groups.filter((group) => group.rows.length).map((group, position) => (
          <Fragment key={group.title ?? position}>
            {group.title ? (
              <tr className={css.group}><th scope="rowgroup" colSpan={1 + dates.length}>{group.title}</th></tr>
            ) : null}
            {group.rows.map((row) => (
              <tr key={row.key} className={row.away ? css.away : undefined}>
                <th scope="row" className={row.long ? css.long : undefined}><div>{row.head}</div></th>
                {dates.map((date, day) => {
                  const value = row.values[day]!;
                  return (
                    <td key={date} className={!row.games || row.games[day] || value ? css.slot : undefined} style={{"--day": day} as CSSProperties}>
                      {value ? <Plate value={value} scale={scale} started={row.starts?.includes(day)} /> : null}
                    </td>
                  );
                })}
                {row.totals.map((total, index) => <td key={index} className={`${css.sum} ${totalClass(index)}`}>{total}</td>)}
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}

export function RowTag({title, children}: {title?: string; children: ReactNode}) {
  return <span className={css.tag} title={title}>{children}</span>;
}

/** What each plate color stands for. */
export function PlateLegend({scale, starts = false}: {scale: Scale; starts?: boolean}) {
  const [a, b, c] = scale.steps;
  return (
    <ul className={css.legend} aria-label="Plate colors">
      <li><i className={css.t1} />Under {a}</li>
      <li><i className={css.t2} />{a}–{b - 1}</li>
      <li><i className={css.t3} />{b}–{c - 1}</li>
      <li><i className={css.t4} />{c} or more {scale.unit}</li>
      {starts ? <li><i className={css.peg} />Started the game</li> : null}
    </ul>
  );
}
