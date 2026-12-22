import {createContext, use} from "react";
import type {Club, Meta} from "../contract";

const requests = new Map<string, Promise<unknown>>();

async function request(path: string): Promise<unknown> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/${path}?v=${__BUILD_ID__}`);
  if (!response.ok) throw new Error(`${path} could not be loaded (${response.status}).`);
  return response.json();
}

/** Read one data file, suspending until it arrives. Each file loads once per visit. */
export function useData<T>(path: string): T {
  let pending = requests.get(path);
  if (!pending) {
    pending = request(path);
    // A failed request may be retried; a successful one is reused.
    pending.catch(() => requests.delete(path));
    requests.set(path, pending);
  }
  return use(pending) as T;
}

const MetaContext = createContext<Meta | null>(null);
export const MetaProvider = MetaContext.Provider;

export function useMeta(): Meta {
  return use(MetaContext)!;
}

/** Look up clubs by MLB id. An undecided postseason opponent has no club. */
export function useClubs(): (teamId: number) => Club | undefined {
  const {clubs} = useMeta();
  return (teamId) => clubs.find((club) => club.team_id === teamId);
}
