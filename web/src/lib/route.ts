import {useEffect, useState, useTransition} from "react";

export type Route =
  | {page: "team"; club: string | null}
  | {page: "bullpens"}
  | {page: "season"}
  | {page: "pitchers"}
  | {page: "pitcher"; id: number}
  | {page: "roles"};

/** Addresses: `#/team/bal`, `#/bullpens`, `#/season`, `#/pitchers`, `#/pitchers/676263`, `#/roles`. */
export function parseRoute(hash: string): Route {
  const [page, detail] = hash.replace(/^#\/?/, "").toLowerCase().split("/");
  if (page === "bullpens" || page === "season" || page === "roles") return {page};
  if (page === "pitchers") return detail && /^\d+$/.test(detail) ? {page: "pitcher", id: Number(detail)} : {page};
  return {page: "team", club: page === "team" && detail ? detail : null};
}

/** The data a page opens with, so it can load alongside the app instead of after it. */
export function routeFile(route: Route): string | null {
  switch (route.page) {
    case "team": return route.club ? `teams/${route.club}.json` : null; // the default team is in meta.json
    case "pitcher": return `pitchers/${route.id}.json`;
    case "roles": return "reviews.json";
    default: return `${route.page}.json`;
  }
}

export const teamHref = (abbreviation: string) => `#/team/${abbreviation.toLowerCase()}`;
export const pitcherHref = (pitcherId: number) => `#/pitchers/${pitcherId}`;

/** Follow the address bar, keeping the current page visible while the next one loads. */
export function useRoute(): {route: Route; pending: boolean} {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash));
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    const follow = () => startTransition(() => setRoute(parseRoute(window.location.hash)));
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route]);
  return {route, pending};
}
