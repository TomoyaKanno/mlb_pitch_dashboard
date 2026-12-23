import css from "./Relay.module.css";
import {surnames} from "../lib/format";

/** Shares of a game wide enough to name under the bar. */
const NAMED_SHARE = 0.13;

/**
 * Everyone who pitched for a team in a game, each as wide as his pitch count.
 * With a `subject`, that pitcher stands out and the rest step back.
 */
export function Relay({staff, subject}: {
  staff: readonly {pitcher_id: number; name: string; pitches: number}[]; subject?: number;
}) {
  const total = staff.reduce((sum, row) => sum + row.pitches, 0);
  const short = surnames(staff.map((row) => row.name));
  return (
    <ol className={`${css.relay} ${subject ? css.quiet : ""}`} aria-label="Pitches by each pitcher, in order">
      {staff.map((row, index) => (
        <li
          key={row.pitcher_id} style={{flexGrow: row.pitches}} title={`${row.name}: ${row.pitches} pitches`}
          className={row.pitcher_id === subject ? css.subject : index === 0 ? css.first : undefined}
        >
          <b>{row.pitches}</b>
          {row.pitches / total >= NAMED_SHARE ? <span>{short.get(row.name)}</span> : <span className="sr-only">{row.name}</span>}
        </li>
      ))}
    </ol>
  );
}
