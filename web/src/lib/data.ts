import {createContext, use} from "react";
import type {Club, Meta} from "../contract";

/** `?replay` opens the in-season morning the site keeps while no games are played. */
export const replaying = new URLSearchParams(window.location.search).has("replay");

const requests = new Map<string, Promise<unknown>>();
const failed = new Set<string>();

async function request(path: string): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${replaying ? "replay/" : ""}${path}?v=${__BUILD_ID__}`);
  if (replaying && response.status === 404) {
    // The replay goes away on Opening Day. An old link to it opens the latest page instead.
    window.location.replace(`./${window.location.hash}`);
    await new Promise(() => {}); // keep "Loading…" up until the browser leaves
  }
  if (!response.ok) throw new Error(`${path} could not be loaded (${response.status}).`);
  return response.json();
}

/**
 * Start loading a data file, once per visit. A failure is kept until
 * `forgetFailures`, because React renders again to report it and must not start
 * a new request then.
 */
export function load(path: string): Promise<unknown> {
  let pending = requests.get(path);
  if (!pending) {
    pending = request(path);
    pending.catch(() => failed.add(path));
    requests.set(path, pending);
  }
  return pending;
}

/** Read one data file, suspending until it arrives. */
export function useData<T>(path: string): T {
  return use(load(path)) as T;
}

/** Let the next render request the failed files again. */
export function forgetFailures(): void {
  for (const path of failed) requests.delete(path);
  failed.clear();
}

const MetaContext = createContext<Meta | null>(null);
export const MetaProvider = MetaContext.Provider;

export function useMeta(): Meta {
  return use(MetaContext)!;
}

/** Whether the regular season was over when the data was collected. */
export function useSeasonFinished(): boolean {
  const meta = useMeta();
  return meta.generated_at.slice(0, 10) > meta.regular_season_end;
}

/** Look up clubs by MLB id. An undecided postseason opponent has no club. */
export function useClubs(): (teamId: number) => Club | undefined {
  const {clubs} = useMeta();
  return (teamId) => clubs.find((club) => club.team_id === teamId);
}
