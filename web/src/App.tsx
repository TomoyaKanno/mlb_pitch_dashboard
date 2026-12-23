import {Component, Suspense, type ReactNode} from "react";
import css from "./App.module.css";
import type {Meta} from "./contract";
import {forgetFailures, MetaProvider, replaying, useData, useMeta} from "./lib/data";
import {fullDate, integer} from "./lib/format";
import {useNow} from "./lib/now";
import {useRoute, type Route} from "./lib/route";
import {overdueDays} from "./lib/workload";
import {BullpensPage} from "./pages/Bullpens";
import {PitcherPage} from "./pages/Pitcher";
import {PitchersPage} from "./pages/Pitchers";
import {RolesPage} from "./pages/Roles";
import {SeasonPage} from "./pages/Season";
import {TeamPage} from "./pages/Team";

const NAV: {href: string; label: string; pages: Route["page"][]}[] = [
  {href: "#/team", label: "Team", pages: ["team"]},
  {href: "#/bullpens", label: "Bullpens", pages: ["bullpens"]},
  {href: "#/season", label: "Season", pages: ["season"]},
  {href: "#/pitchers", label: "Pitchers", pages: ["pitchers", "pitcher"]},
  {href: "#/roles", label: "Roles", pages: ["roles"]},
];

function Header({page}: {page: Route["page"]}) {
  return (
    <header className={css.header}>
      <a className={css.brand} href="#/team"><img src="icon.svg" alt="" width={30} height={30} />MLB Pitch Workload</a>
      <nav className={css.nav} aria-label="Pages">
        {NAV.map((item) => (
          <a key={item.href} href={item.href} aria-current={item.pages.includes(page) ? "page" : undefined}>{item.label}</a>
        ))}
      </nav>
    </header>
  );
}

function Page({route}: {route: Route}) {
  switch (route.page) {
    case "team": return <TeamPage abbreviation={route.club} />;
    case "bullpens": return <BullpensPage />;
    case "season": return <SeasonPage />;
    case "pitchers": return <PitchersPage />;
    case "pitcher": return <PitcherPage pitcherId={route.id} />;
    case "roles": return <RolesPage />;
  }
}

/** Shows what failed and offers a retry, while every other page stays usable. */
class LoadBoundary extends Component<{children: ReactNode}, {error: Error | null}> {
  override state: {error: Error | null} = {error: null};
  static getDerivedStateFromError(error: Error) {
    return {error};
  }
  retry = () => {
    forgetFailures();
    this.setState({error: null});
  };
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={css.message} role="alert">
        <h1>This page didn't load</h1>
        <p>{this.state.error.message}</p>
        <button type="button" onClick={this.retry}>Try again</button>
      </div>
    );
  }
}

function StatusNotices() {
  const meta = useMeta();
  const days = overdueDays(meta.generated_at, meta.postseason_end, useNow());
  const {stale_games: stale, missing_games: missing, scheduled_games: scheduled} = meta.status;
  return (
    <>
      {replaying ? (
        <p className={css.replay}>
          This is the morning of {fullDate(meta.replay_date!)}, with end-of-season rosters. <a href={`./${window.location.hash}`}>Back to the latest</a>
        </p>
      ) : null}
      {days > 0 ? (
        <p className={css.notice} role="status">
          The last update was {days === 1 ? "a day" : `${days} days`} ago, so the latest games may be missing.
        </p>
      ) : null}
      {stale + missing > 0 ? (
        <p className={css.notice} role="status">
          The last update couldn't refresh {integer.format(stale + missing)} of {integer.format(scheduled)} games
          {missing ? `, and ${integer.format(missing)} of those have no data yet` : ""}. The next update retries them.
        </p>
      ) : null}
    </>
  );
}

function Footer() {
  const meta = useMeta();
  const updated = new Intl.DateTimeFormat("en-US", {dateStyle: "medium", timeStyle: "short"})
    .format(new Date(meta.generated_at));
  return (
    <footer className={css.footer}>
      <p>
        Updated {updated} with {integer.format(meta.status.current_games)} games from the {meta.season} season.
        {meta.data_commit ? ` Data version ${meta.data_commit.slice(0, 8)}.` : ""}
      </p>
      <p>Counts come from MLB's public box scores. They describe work done, not fatigue or availability.</p>
    </footer>
  );
}

function Shell() {
  const meta = useData<Meta>("meta.json");
  const {route, pending} = useRoute();
  return (
    <MetaProvider value={meta}>
      <Header page={route.page} />
      <main className={`${css.main} ${pending ? css.pending : ""}`} aria-busy={pending}>
        <StatusNotices />
        {/* Outside the keyed boundary, so the current page stays up while the next one loads. */}
        <Suspense fallback={<p className={css.message}>Loading…</p>}>
          <LoadBoundary key={JSON.stringify(route)}>
            <Page route={route} />
          </LoadBoundary>
        </Suspense>
        <Footer />
      </main>
    </MetaProvider>
  );
}

export function App() {
  return (
    <LoadBoundary>
      <Suspense fallback={<p className={css.message}>Loading…</p>}>
        <Shell />
      </Suspense>
    </LoadBoundary>
  );
}
