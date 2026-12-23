import type {CSSProperties, ReactNode} from "react";
import css from "./Board.module.css";

/** Number plates with their labels, such as a season's totals. */
export function Plates({items}: {items: readonly {label: string; value: ReactNode}[]}) {
  return (
    <dl className={css.plates}>
      {items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
    </dl>
  );
}

/** Width of a title in ems of the display face, whose letters come in a few widths. */
function paintedWidth(title: string): number {
  return [...title.toUpperCase()].reduce((width, letter) => (
    width + (/[MW]/.test(letter) ? 0.83 : /[NÑ]/.test(letter) ? 0.6 : /[I1.' ]/.test(letter) ? 0.28 : 0.51)
  ), 0);
}

/**
 * The page's scoreboard: its title in painted letters, then one or two
 * sentences that answer the page's question, then the numbers behind them.
 */
export function Board({
  title, kicker, logo, aside, asideWidth = 0, say, children,
}: {
  title: string;
  /** Smaller first line of the title, such as a given name. */
  kicker?: string;
  logo?: ReactNode;
  /** Shown at the end of the title row. `asideWidth` is what it and the logo need on a phone. */
  aside?: ReactNode;
  asideWidth?: number;
  say?: ReactNode;
  children?: ReactNode;
}) {
  const style = {"--ems": Math.max(paintedWidth(title), 2.9), "--aside": `${asideWidth}px`} as CSSProperties;
  return (
    <section className={css.board} data-board>
      <title>{`${kicker ? `${kicker} ` : ""}${title} · MLB Pitch Workload`}</title>
      <div className={css.inner}>
        <div className={css.top}>
          {logo ? <div className={css.logo}>{logo}</div> : null}
          <h1 className={`${css.title} ${/\p{M}/u.test(title.normalize("NFD")) ? css.accented : ""}`} style={style}>{kicker ? <small>{kicker} </small> : null}{title}</h1>
          {aside}
        </div>
        {say ? <p className={css.say}>{say}</p> : null}
        {children}
      </div>
    </section>
  );
}

export function BoardSection({title, note, children}: {title?: string; note?: ReactNode; children: ReactNode}) {
  return (
    <div className={css.section}>
      {title ? <h2>{title}</h2> : null}
      {children}
      {note ? <p className={css.note}>{note}</p> : null}
    </div>
  );
}
