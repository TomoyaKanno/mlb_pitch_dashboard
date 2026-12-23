import {useState} from "react";
import type {PitcherTotals} from "../contract";
import {era, innings, integer, pitchesPerInning, strikeRate} from "../lib/format";
import {MoreButton, PitcherLink, table} from "./ui";

const COLLAPSED = 12;

export function StaffTable({staff}: {staff: readonly PitcherTotals[]}) {
  const [all, setAll] = useState(false);
  return (
    <>
      <table className={table.base} data-table="staff">
        <thead>
          <tr>
            <th scope="col">Pitcher</th><th scope="col" className={table.strong}>Pitches</th>
            <th scope="col">Games</th><th scope="col" className={table.medium}>Starts</th><th scope="col">IP</th>
            <th scope="col" className={table.wide}>Per inning</th><th scope="col" className={table.wide}>Strikes</th>
            <th scope="col" className={table.wide}>K</th><th scope="col" className={table.wide}>BB</th><th scope="col">ERA</th>
          </tr>
        </thead>
        <tbody>
          {(all ? staff : staff.slice(0, COLLAPSED)).map((row) => (
            <tr key={row.pitcher_id}>
              <th scope="row"><PitcherLink id={row.pitcher_id}>{row.name}</PitcherLink></th>
              <td className={table.strong}>{integer.format(row.pitches)}</td>
              <td>{row.games}</td><td className={table.medium}>{row.starts}</td><td>{innings(row.outs)}</td>
              <td className={table.wide}>{pitchesPerInning(row)}</td><td className={table.wide}>{strikeRate(row)}</td>
              <td className={table.wide}>{row.strikeouts}</td><td className={table.wide}>{row.walks}</td><td>{era(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {staff.length > COLLAPSED ? (
        <MoreButton onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${staff.length} pitchers`}</MoreButton>
      ) : null}
    </>
  );
}
