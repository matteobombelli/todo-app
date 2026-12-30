import { useEffect, useMemo, useState } from "react";
import type { ExternalEvent } from "../../shared/agenda";
import type { Connection, SharedEvent } from "../../shared/connections";
import { occurrencesInRange, type Occurrence } from "../../shared/recurrence";
import { api } from "../api/client";
import { useConnections } from "../connections/ConnectionsProvider";
import { useData } from "../data/hooks";
import { store } from "../data/instance";

export function useOccurrences(from: string, to: string): Occurrence[] {
  const { events, event_exceptions } = useData().tables;
  return useMemo(
    () => occurrencesInRange(Object.values(events), Object.values(event_exceptions), from, to),
    [events, event_exceptions, from, to],
  );
}

/**
 * A range's entries from the server, or while offline from the last fetch, which is kept under
 * `key`. A null path fetches nothing; a new `version` fetches the same range again.
 */
function useFetchedRange<T>(key: string, path: string | null, version = ""): T[] {
  const [state, setState] = useState<{ key: string; events: T[] }>({ key, events: [] });

  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    // The cache read and the fetch race; once the fresh answer is in, the cached one is ignored.
    let fresh = false;
    const show = (events: T[]) => {
      if (!cancelled) setState({ key, events });
    };
    void store.cacheGet<T[]>(key).then((cached) => cached && !fresh && show(cached));
    api<{ events: T[] }>(path)
      .then(({ events }) => {
        fresh = true;
        show(events);
        return store.cachePut(key, events);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key, path, version]);

  return state.key === key ? state.events : [];
}

/** Save-the-date entries overlapping [from, to]; the last fetch of the same range while offline. */
export function useStdDates(from: string, to: string): ExternalEvent[] {
  return useFetchedRange(`${from}..${to}`, `/std/dates?from=${from}&to=${to}`);
}

export interface PeerEvent extends SharedEvent {
  owner: Connection;
}

/** The events overlapping [from, to] of the connections shown on the calendar. */
export function usePeerEvents(from: string, to: string): PeerEvent[] {
  const { connections, version } = useConnections();
  const peers = useMemo(() => connections.filter((c) => c.status === "connected"), [connections]);
  const events = useFetchedRange<SharedEvent>(
    `connections:${from}..${to}`,
    peers.length ? `/connections/events?from=${from}&to=${to}` : null,
    `${version}:${peers.map((c) => c.user_id).join()}`,
  );
  // Looked up in the list rather than trusted from the cache: someone no longer connected drops out.
  return useMemo(
    () => peers.filter((c) => c.shown).flatMap((owner) => events.filter((e) => e.user_id === owner.user_id).map((e) => ({ ...e, owner }))),
    [peers, events],
  );
}
