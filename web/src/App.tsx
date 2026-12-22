import {Component, Suspense, type ReactNode} from "react";
import type {Meta} from "./contract";
import {forgetFailures, MetaProvider, useData, useMeta} from "./lib/data";
import {integer} from "./lib/format";
import {useNow} from "./lib/now";
import {useRoute, type Route} from "./lib/route";
import {overdueDays} from "./lib/workload";
import {BullpensPage} from "./pages/Bullpens";
import {PitcherPage} from "./pages/Pitcher";
import {PitchersPage} from "./pages/Pitchers";
import {RolesPage} from "./pages/Roles";
import {SeasonPage} from "./pages/Season";
import {TeamPage} from "./pages/Team";

const NAV: {href: string; label: string; pages: Route["page"][]; icon: string}[] = [
  {href: "#/team", label: "Team", pages: ["team"], icon: "M12 4l8 8-8 8-8-8zM12 9v6M9 12h6"},
  {href: "#/bullpens", label: "Bullpens", pages: ["bullpens"], icon: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"},
  {href: "#/season", label: "Season", pages: ["season"], icon: "M4 20V12M10 20V5M16 20v-9M21 20H3"},
  {href: "#/pitchers", label: "Pitchers", pages: ["pitchers", "pitcher"], icon: "M12 3a9 9 0 100 18 9 9 0 000-18zM7 5q4 7 0 14M17 5q-4 7 0 14"},
  {href: "#/roles", label: "Roles", pages: ["roles"], icon: "M4 8h14l-4-4M20 16H6l4 4"},
];

function TopBar({page}: {page: Route["page"]}) {
  return (
    <header className="top-bar">
      <a className="brand" href="#/team">
        <img src="icon.svg" alt="" width={28} height={28} />
        MLB Pitch Workload
      </a>
      <nav aria-label="Pages">
        {NAV.map((item) => (
          <a key={item.href} href={item.href} aria-current={item.pages.includes(page) ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={item.icon} /></svg>
            {item.label}
          </a>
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
      <div className="empty" role="alert">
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
      {days > 0 ? (
        <p className="notice" role="status">
          The last update was {days === 1 ? "a day" : `${days} days`} ago, so the latest games may be missing.
        </p>
      ) : null}
      {stale + missing > 0 ? (
        <p className="notice" role="status">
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
    <footer className="footer">
      <p>
        {meta.season} season · {integer.format(meta.status.current_games)} games · Updated {updated}
        {meta.data_commit ? <> · Data <code>{meta.data_commit.slice(0, 8)}</code></> : null}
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
      <TopBar page={route.page} />
      <main className={pending ? "is-pending" : undefined} aria-busy={pending}>
        <StatusNotices />
        <LoadBoundary key={JSON.stringify(route)}>
          <Suspense fallback={<p className="empty">Loading…</p>}>
            <Page route={route} />
          </Suspense>
        </LoadBoundary>
        <Footer />
      </main>
    </MetaProvider>
  );
}

export function App() {
  return (
    <LoadBoundary>
      <Suspense fallback={<p className="empty">Loading…</p>}>
        <Shell />
      </Suspense>
    </LoadBoundary>
  );
}
