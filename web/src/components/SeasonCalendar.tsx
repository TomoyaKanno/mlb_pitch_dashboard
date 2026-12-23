import {BoardSection} from "./Board";
import {Plate, PlateLegend, RELIEF_OUTING, START} from "./PlateGrid";
import type {Outing} from "../contract";
import {fullDate, monthName} from "../lib/format";
import css from "./SeasonCalendar.module.css";

const daysIn = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();

/** Every day of a pitcher's season, with a plate on the days he pitched. */
export function SeasonCalendar({outings, first, last}: {outings: readonly Outing[]; first: string; last: string}) {
  const starts = outings.filter((outing) => outing.started).length;
  const scale = starts * 2 >= outings.length ? START : RELIEF_OUTING;
  // Pegs only tell something apart when he has done both jobs.
  const mixed = starts > 0 && starts < outings.length;
  const days = Map.groupBy(outings, (outing) => outing.date);
  const [from, to] = [Number(first.slice(5, 7)), Number(last.slice(5, 7))];
  const months = Array.from({length: to - from + 1}, (_, index) => `${first.slice(0, 5)}${String(from + index).padStart(2, "0")}`);
  return (
    <BoardSection>
      <div className={`${css.month} ${css.numbers}`} aria-hidden="true">
        <span />{Array.from({length: 31}, (_, index) => <b key={index}>{index + 1}</b>)}
      </div>
      {months.map((month) => (
        <div
          key={month} role="group" aria-label={monthName(`${month}-01`)}
          className={`${css.month} ${`${month}-16` < first ? css.late : ""} ${`${month}-17` > last ? css.early : ""}`}
        >
          <span>{monthName(`${month}-01`).slice(0, 3)}<i> 1</i></span>
          {Array.from({length: daysIn(month)}, (_, index) => {
            const date = `${month}-${String(index + 1).padStart(2, "0")}`;
            const played = days.get(date);
            const second = index === 16 ? <span key="second" className={css.second} aria-hidden="true">{monthName(date).slice(0, 3)} 17</span> : null;
            return [second, (
              <div key={date} className={`${css.day} ${date < first || date > last ? css.off : ""}`} title={played ? fullDate(date) : undefined}>
                {played ? (
                  <Plate
                    value={played.reduce((sum, outing) => sum + outing.pitches, 0)} scale={scale}
                    started={mixed && played.some((outing) => outing.started)}
                  />
                ) : null}
              </div>
            )];
          })}
        </div>
      ))}
      <PlateLegend scale={scale} starts={mixed} />
    </BoardSection>
  );
}
