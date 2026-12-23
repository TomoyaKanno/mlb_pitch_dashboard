import {useId, type ReactNode} from "react";
import {useMeta} from "../lib/data";
import {pitcherHref} from "../lib/route";
import css from "./ui.module.css";

/** Class names shared by every table on the page. */
export const table = {base: css.table!, strong: css.strong!, wide: css.wide!, medium: css.medium!};

const hideBroken = (event: {currentTarget: HTMLImageElement}) => {
  event.currentTarget.style.visibility = "hidden";
};

/** A club's cap logo, drawn for the board's dark paint or for the page. */
export function Logo({teamId, size = 24, on = "page"}: {teamId: number; size?: number; on?: "page" | "board"}) {
  const source = (surface: "dark" | "light") => `https://www.mlbstatic.com/team-logos/team-cap-on-${surface}/${teamId}.svg`;
  return (
    <picture>
      <source srcSet={source("dark")} media={on === "board" ? "all" : "(prefers-color-scheme: dark)"} />
      <img className={css.logo} src={source("light")} alt="" width={size} height={size} loading="lazy" onError={hideBroken} />
    </picture>
  );
}

/** MLB's public headshot, left out while MLB publishes only placeholders. */
export function Portrait({pitcherId, width}: {pitcherId: number; width: number}) {
  const {portraits} = useMeta();
  if (!portraits) return null;
  const height = Math.round(width * 1.32);
  return (
    <img
      className={css.portrait} alt="" width={width} height={height} loading="lazy" onError={hideBroken}
      src={`https://img.mlbstatic.com/mlb-photos/image/upload/w_${height * 2},d_people:generic:headshot:67:current.png,q_auto:best,f_auto/v1/people/${pitcherId}/headshot/67/current`}
    />
  );
}

export function PitcherLink({id, children}: {id: number; children: ReactNode}) {
  return <a href={pitcherHref(id)}>{children}</a>;
}

export function Section({title, note, aside, children}: {
  title: ReactNode; note?: ReactNode; aside?: ReactNode; children?: ReactNode;
}) {
  const id = useId();
  return (
    <section className={css.section} aria-labelledby={id}>
      <header className={css.head}>
        <h2 id={id}>{title}</h2>
        {note ? <p className={css.note}>{note}</p> : null}
        {aside}
      </header>
      {children}
    </section>
  );
}

/** Two sections side by side where there is room. */
export function Pair({children}: {children: ReactNode}) {
  return <div className={css.pair}>{children}</div>;
}

export function OutsideLink({href, children}: {href: string; children: ReactNode}) {
  return <a className={css.outside} href={href} target="_blank" rel="noreferrer">{children}</a>;
}

export function Tabs<T extends string>({label, options, value, onChange}: {
  label: string;
  options: readonly {value: T; label: string}[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={css.tabs} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function MoreButton({onClick, children}: {onClick: () => void; children: ReactNode}) {
  return <button type="button" className={css.more} onClick={onClick}>{children}</button>;
}

export function Empty({children}: {children: ReactNode}) {
  return <p className={css.empty}>{children}</p>;
}
