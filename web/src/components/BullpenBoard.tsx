import {Fragment, useLayoutEffect, useRef} from "react";
import type {ArmGroup, BullpenBoard as Board} from "../contract";
import {longDate} from "../lib/format";
import {trailing} from "../lib/workload";
import {Card, DayHeading, HeatCell, HEAVY_OUTING, PitcherLink} from "./ui";

const TOTALS = [3, 5, 14];
const GROUPS: Record<ArmGroup, string> = {
  active: "Active relievers",
  other: "Also pitched in relief",
  unavailable: "No longer active",
};

export function BullpenBoard({board}: {board: Board}) {
  const scroller = useRef<HTMLDivElement>(null);
  // Open on the newest days and totals; older days are a scroll to the left.
  useLayoutEffect(() => {
    scroller.current!.scrollLeft = scroller.current!.scrollWidth;
  }, [board]);
  return (
    <Card
      title="Bullpen, last 14 days"
      note="Every pitch by day for anyone used in relief. An S marks a start, and solid cells are outings of 25 or more."
    >
      <div className="scroll" ref={scroller}>
        <table className="board">
          <thead>
            <tr>
              <th scope="col">Pitcher</th>
              {board.dates.map((date) => <th key={date} scope="col"><DayHeading date={date} /></th>)}
              {TOTALS.map((days) => <th key={days} scope="col" className="total" title={`Last ${days} days`}>{days}D</th>)}
            </tr>
          </thead>
          <tbody>
            {board.arms.map((arm, index) => (
              <Fragment key={arm.pitcher_id}>
                {arm.group === board.arms[index - 1]?.group ? null : (
                  <tr className="group"><th scope="rowgroup" colSpan={1 + board.dates.length + TOTALS.length}><span>{GROUPS[arm.group]}</span></th></tr>
                )}
                <tr className={arm.group}>
                  <th scope="row">
                    <PitcherLink id={arm.pitcher_id} name={arm.name} />
                    {arm.closer ? <span className="badge" title="Depth-chart closer">CL</span> : null}
                    {arm.badge ? <span className="badge" title={arm.badge_description ?? undefined}>{arm.badge}</span> : null}
                  </th>
                  {board.dates.map((date, day) => {
                    const pitches = arm.pitches[day]!;
                    const started = arm.start_days.includes(day);
                    return (
                      <HeatCell
                        key={date} pitches={pitches} heavy={HEAVY_OUTING} started={started}
                        label={`${arm.name}, ${longDate(date)}: ${pitches ? `${pitches} pitches${started ? ", started" : ""}` : "did not pitch"}`}
                      />
                    );
                  })}
                  {TOTALS.map((days) => <td key={days} className="total">{trailing(arm.pitches, days)}</td>)}
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
