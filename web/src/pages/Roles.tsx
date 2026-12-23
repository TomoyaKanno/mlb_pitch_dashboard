import {useState} from "react";
import type {ReviewsReport, RoleDecision} from "../contract";
import {Board, Plates} from "../components/Board";
import {Relay} from "../components/Relay";
import {Empty, Logo, MoreButton, Pair, PitcherLink, Section} from "../components/ui";
import {useClubs, useData} from "../lib/data";
import {boxScoreUrl, fullDate, integer, shortDate} from "../lib/format";
import css from "./Roles.module.css";

const COLLAPSED = 8;
/** A made-up game: an opener, the pitcher who follows him, and three relievers. */
const EXAMPLE = [16, 74, 18, 21, 13];

function Example() {
  const strip = (starter: number) => (
    <ol>
      {EXAMPLE.map((pitches, index) => (
        <li key={index} style={{flexGrow: pitches, flexBasis: 0}} className={index === starter ? css.starter : undefined}>
          {pitches}<span className="sr-only">{index === starter ? " as the starter" : " in relief"}</span>
        </li>
      ))}
    </ol>
  );
  return (
    <>
      <dl className={css.example}>
        <dt>Official</dt><dd>{strip(0)}</dd>
        <dt>By job</dt><dd>{strip(1)}</dd>
      </dl>
      <p className={css.note}>An example game, with the starter in white. An opener throws 16 pitches, the next pitcher throws 74, and three relievers finish.</p>
    </>
  );
}

/** The decision and its reason, without the date and team that the heading already shows. */
function explain({official_role: from, adjusted_role: to, reason}: RoleDecision): string {
  const job = {SP: "starter", RP: "reliever"};
  const why = reason.replace(/^\d{4}-\d{2}-\d{2} [A-Z]+: /, "");
  return `${from === to ? "Stays" : "Counts as"} a ${job[to]}. ${why.charAt(0).toUpperCase()}${why.slice(1)}`;
}

function Decisions({rows, pending = false}: {rows: readonly RoleDecision[]; pending?: boolean}) {
  const club = useClubs();
  const [all, setAll] = useState(false);
  return (
    <>
      <ul className={css.decisions}>
        {(all ? rows : rows.slice(0, COLLAPSED)).map((row) => {
          const subject = row.staff.find((use) => use.pitcher_id === row.pitcher_id)!;
          return (
            <li key={`${row.game_pk}-${row.pitcher_id}`}>
              <header>
                <Logo teamId={row.team_id} size={24} />
                <strong><PitcherLink id={subject.pitcher_id}>{subject.name}</PitcherLink></strong>
                <span>{club(row.team_id)!.nickname}</span>
                <time dateTime={row.date}><a href={boxScoreUrl(row.game_pk)} target="_blank" rel="noreferrer" title={fullDate(row.date)}>{shortDate(row.date)}</a></time>
              </header>
              <p>{pending ? "Counts as a reliever until someone decides." : explain(row)}</p>
              <Relay staff={row.staff} subject={row.pitcher_id} />
            </li>
          );
        })}
      </ul>
      {rows.length > COLLAPSED ? <MoreButton onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${rows.length}`}</MoreButton> : null}
    </>
  );
}

export function RolesPage() {
  const report = useData<ReviewsReport>("reviews.json");
  return (
    <>
      <Board
        title="Roles"
        say="MLB calls whoever throws the first pitch the starter. This site also counts pitches by the job each pitcher did, so a one-inning opener is bullpen work and the pitcher who covers the middle of the game is a starter."
      >
        <Example />
        <Plates spread items={[
          {label: "Openers found", value: integer.format(report.automatic_openers)},
          {label: "Bulk pitchers found", value: integer.format(report.automatic_bulk)},
          {label: "Decided by hand", value: integer.format(report.decisions.length)},
          {label: "Waiting for review", value: integer.format(report.pending.length)},
        ]} />
      </Board>
      <Section title="How a role changes">
        <ul className={css.rules}>
          <li><h3>Openers</h3><p>A reliever who starts, throws 40 pitches or fewer, and hands over to someone who throws 45 or more counts as bullpen.</p></li>
          <li><h3>Bulk pitchers</h3><p>The pitcher behind an opener counts as a starter. So does anyone who throws 45 or more in relief within four weeks of a real start.</p></li>
          <li><h3>Everything else</h3><p>The official role stays. Relief outings of 55 or more without that evidence wait below for a person to decide. Postseason games always keep the official role.</p></li>
        </ul>
      </Section>
      <Pair>
        <Section
          title="Waiting for review"
          note={report.reviewed_through ? `Long relief outings since the last review on ${shortDate(report.reviewed_through)}.` : undefined}
        >
          {report.pending.length ? <Decisions rows={report.pending} pending /> : <Empty>Nothing is waiting.</Empty>}
        </Section>
        <Section title="Decided by hand" note="Each decision and the reason for it.">
          {report.decisions.length ? <Decisions rows={report.decisions} /> : <Empty>No decisions by hand this season.</Empty>}
        </Section>
      </Pair>
    </>
  );
}
