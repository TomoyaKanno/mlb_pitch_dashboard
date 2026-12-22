import {useId, type CSSProperties, type ReactNode} from "react";
import type {Starter} from "../contract";
import {useClubs} from "../lib/data";
import {shortDate, shortName} from "../lib/format";
import {pitcherHref} from "../lib/route";
import {heatShare} from "../lib/workload";

/** Pitches in one relief outing that count as heavy, and in one bullpen's day. */
export const HEAVY_OUTING = 25;
export const HEAVY_BULLPEN_DAY = 90;

const hideBroken = (event: {currentTarget: HTMLImageElement}) => {
  event.currentTarget.style.visibility = "hidden";
};

export function Logo({teamId, size = 24}: {teamId: number; size?: number}) {
  return (
    <img
      className="logo" src={`https://www.mlbstatic.com/team-logos/${teamId}.svg`} alt=""
      width={size} height={size} loading="lazy" onError={hideBroken}
    />
  );
}

/** MLB's public headshot; its own placeholder covers missing photos. */
export function Portrait({pitcherId, width = 36}: {pitcherId: number; width?: number}) {
  const height = Math.round(width * 1.32);
  return (
    <img
      className="portrait" alt="" width={width} height={height} loading="lazy" onError={hideBroken}
      src={`https://img.mlbstatic.com/mlb-photos/image/upload/w_${height * 2},d_people:generic:headshot:67:current.png,q_auto:best,f_auto/v1/people/${pitcherId}/headshot/67/current`}
    />
  );
}

export function PitcherLink({id, name}: {id: number; name: string}) {
  return (
    <a className="pitcher-link" href={pitcherHref(id)}>
      <span className="name-full">{name}</span>
      <span className="name-short" aria-hidden="true">{shortName(name)}</span>
    </a>
  );
}

export function ClubTag({teamId, long = false}: {teamId: number; long?: boolean}) {
  const club = useClubs()(teamId);
  return (
    <span className="club-tag" title={club?.name}>
      <Logo teamId={teamId} size={20} />
      {long ? <span className="club-long">{club?.name ?? "To be decided"}</span> : null}
      <span className={long ? "club-short" : undefined}>{club?.abbreviation ?? "TBD"}</span>
    </span>
  );
}

/** "Sep 21", breaking after the month where a column is narrow. */
export function DayHeading({date}: {date: string}) {
  const [month, day] = shortDate(date).split(" ");
  return <>{month} <span className="day">{day}</span></>;
}

export function Card({
  title, note, aside, className = "", children,
}: {
  title: string;
  note?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`card ${className}`} aria-labelledby={id}>
      <header className="card-header">
        <div>
          <h2 id={id}>{title}</h2>
          {note ? <p className="note">{note}</p> : null}
        </div>
        {aside}
      </header>
      {children}
    </section>
  );
}

export function PageHeader({title, children, aside}: {title: string; children?: ReactNode; aside?: ReactNode}) {
  return (
    <header className="page-header">
      <title>{`${title} · MLB Pitch Workload`}</title>
      <div>
        <h1>{title}</h1>
        {children}
      </div>
      {aside}
    </header>
  );
}

export function Segmented<T extends string>({
  label, options, value, onChange,
}: {
  label: string;
  options: readonly {value: T; label: string}[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function HeatCell({
  pitches, heavy, label, started = false, className = "",
}: {
  pitches: number;
  heavy: number;
  label: string;
  started?: boolean;
  className?: string;
}) {
  const classes = ["heat", className, pitches ? "used" : "", pitches >= heavy ? "heavy" : ""].filter(Boolean).join(" ");
  const style = pitches ? ({"--heat": `${heatShare(pitches, heavy)}%`} as CSSProperties) : undefined;
  return (
    <td className={classes} style={style} title={label} aria-label={label}>
      {pitches || ""}{started ? <sup>S</sup> : null}
    </td>
  );
}

export function Tiles({items}: {items: readonly {label: string; value: ReactNode}[]}) {
  return (
    <dl className="tiles">
      {items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
    </dl>
  );
}

export function restLabel(starter: Pick<Starter, "days_rest">): string {
  if (starter.days_rest == null) return "No starts yet";
  return starter.days_rest === 1 ? "1 day rest" : `${starter.days_rest} days rest`;
}
