import {useEffect, useState} from "react";
import {replaying, useMeta} from "./data";

/** The current time in milliseconds, updated each minute. A replay stays at its own morning. */
export function useNow(): number {
  const {generated_at: morning} = useMeta();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return replaying ? Date.parse(morning) : now;
}
