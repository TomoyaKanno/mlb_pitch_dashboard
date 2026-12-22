import {useState} from "react";
import type {PitcherTotals} from "../contract";
import {era, innings, integer, pitchesPerInning, strikeRate} from "../lib/format";
import {Card, PitcherLink} from "./ui";

const COLLAPSED = 10;

export function StaffTable({staff}: {staff: readonly PitcherTotals[]}) {
  const [expanded, setExpanded] = useState(false);
  const rows = expanded ? staff : staff.slice(0, COLLAPSED);
  return (
    <Card title="Season workload" note="Regular-season pitches thrown for this team.">
      <table className="data staff">
        <thead>
          <tr>
            <th scope="col">Pitcher</th><th scope="col">Pitches</th><th scope="col">Games</th>
            <th scope="col" className="wide">Starts</th><th scope="col">IP</th>
            <th scope="col" className="wide">Pitches per inning</th><th scope="col" className="wide">Strikes</th>
            <th scope="col" className="medium">K</th><th scope="col" className="medium">BB</th><th scope="col">ERA</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.pitcher_id}>
              <th scope="row"><PitcherLink id={row.pitcher_id} name={row.name} /></th>
              <td className="key-value">{integer.format(row.pitches)}</td><td>{row.games}</td>
              <td className="wide">{row.starts}</td><td>{innings(row.outs)}</td>
              <td className="wide">{pitchesPerInning(row)}</td><td className="wide">{strikeRate(row)}</td>
              <td className="medium">{row.strikeouts}</td><td className="medium">{row.walks}</td><td>{era(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {staff.length > COLLAPSED ? (
        <button type="button" className="more" onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer" : `Show all ${staff.length} pitchers`}
        </button>
      ) : null}
    </Card>
  );
}
