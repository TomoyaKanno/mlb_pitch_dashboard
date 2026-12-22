import type {ReviewsReport, RoleDecision} from "../contract";
import {Card, ClubTag, PageHeader, PitcherLink, Tiles} from "../components/ui";
import {useData} from "../lib/data";
import {boxScoreUrl, dayDate, integer, longDate} from "../lib/format";

function Decision({decision, pending = false}: {decision: RoleDecision; pending?: boolean}) {
  const total = decision.staff.reduce((sum, use) => sum + use.pitches, 0);
  const subject = decision.staff.find((use) => use.pitcher_id === decision.pitcher_id)!;
  return (
    <li>
      <header>
        <ClubTag teamId={decision.team_id} />
        <strong><PitcherLink id={subject.pitcher_id} name={subject.name} /></strong>
        <span className="badge">
          {pending ? "Counts as RP for now" : decision.official_role === decision.adjusted_role
            ? `Stays ${decision.adjusted_role}` : `${decision.official_role} to ${decision.adjusted_role}`}
        </span>
        <a href={boxScoreUrl(decision.game_pk)} target="_blank" rel="noreferrer">{dayDate(decision.date)}</a>
      </header>
      {pending ? null : <p>{decision.reason}</p>}
      <ol className="staff-split" aria-label="Pitches by each pitcher that day, in order">
        {decision.staff.map((use) => (
          <li
            key={use.pitcher_id} style={{flexGrow: use.pitches / total}} title={`${use.name}: ${use.pitches} pitches`}
            className={use.pitcher_id === decision.pitcher_id ? "subject" : undefined}
          >
            {use.pitches}
          </li>
        ))}
      </ol>
    </li>
  );
}

export function RolesPage() {
  const report = useData<ReviewsReport>("reviews.json");
  return (
    <>
      <PageHeader title="Starter and bullpen roles">
        <p className="note">
          MLB counts whoever throws the first pitch as the starter. This site keeps that official number and adds an
          adjusted one, so a one-inning opener counts as bullpen work and the pitcher who covers the bulk counts as a starter.
        </p>
      </PageHeader>
      <Tiles
        items={[
          {label: "Openers found automatically", value: integer.format(report.automatic_openers)},
          {label: "Bulk outings found automatically", value: integer.format(report.automatic_bulk)},
          {label: "Decided by hand", value: integer.format(report.decisions.length)},
          {label: "Waiting for review", value: integer.format(report.pending.length)},
        ]}
      />
      <Card title="How a role changes">
        <ul className="rules">
          <li><strong>Openers.</strong> A reliever who starts, throws 40 pitches or fewer, and hands over to someone who throws 45 or more counts as bullpen.</li>
          <li><strong>Bulk pitchers.</strong> The pitcher behind an opener counts as a starter. So does anyone who throws 45 or more in relief within four weeks of a real start.</li>
          <li><strong>Everything else stays official.</strong> Relief outings of 55 or more without that evidence are listed below for a person to decide. Postseason games always keep the official role.</li>
        </ul>
      </Card>
      <div className="columns">
        <Card title="Waiting for review" note={report.reviewed_through ? `Long relief outings since the last review on ${longDate(report.reviewed_through)}.` : undefined}>
          {report.pending.length
            ? <ul className="decisions">{report.pending.map((row) => <Decision key={`${row.game_pk}-${row.pitcher_id}`} decision={row} pending />)}</ul>
            : <p className="empty">Nothing is waiting.</p>}
        </Card>
        <Card title="Decided by hand" note="Each decision and the reason for it.">
          {report.decisions.length
            ? <ul className="decisions">{report.decisions.map((row) => <Decision key={`${row.game_pk}-${row.pitcher_id}`} decision={row} />)}</ul>
            : <p className="empty">No manual decisions this season.</p>}
        </Card>
      </div>
    </>
  );
}
