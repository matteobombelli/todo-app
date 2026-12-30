import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Connection } from "../../shared/connections";
import { api, type ApiInit } from "../api/client";
import { store } from "../data/instance";

interface ConnectionsValue {
  connections: Connection[];
  /** Goes up when the app comes back to the front or online: what connections share may have changed. */
  version: number;
  /** Sends a change; the server's answer replaces the list. */
  change(path: string, init: ApiInit): Promise<void>;
  refresh(): Promise<void>;
}

const ConnectionsContext = createContext<ConnectionsValue | null>(null);

const CACHE_KEY = "connections";

/**
 * The user's connections and requests, with the last known list while offline. Mount it once the
 * store has loaded (that's what clears another user's cache) and for one user at a time.
 */
export function ConnectionsProvider({ children }: { children: ReactNode }) {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [version, setVersion] = useState(0);
  // Only the answer to the latest request counts, so a slow refresh can't undo a change.
  const latest = useRef(0);

  const change = useCallback(async (path: string, init: ApiInit) => {
    const request = ++latest.current;
    const { connections: list } = await api<{ connections: Connection[] }>(path, init);
    if (request !== latest.current) return;
    setConnections(list);
    await store.cachePut(CACHE_KEY, list);
  }, []);
  // Offline or a server hiccup: the list stays as it was.
  const refresh = useCallback(() => change("/connections", {}).catch(() => undefined), [change]);

  useEffect(() => {
    let fresh = false;
    void store.cacheGet<Connection[]>(CACHE_KEY).then((cached) => {
      if (cached && !fresh) setConnections(cached);
    });
    void change("/connections", {}).then(
      () => (fresh = true),
      () => undefined,
    );
    const again = () => {
      if (document.visibilityState !== "visible") return;
      void refresh();
      setVersion((v) => v + 1);
    };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => {
      // An answer still on its way belongs to whoever was signed in.
      latest.current++;
      fresh = true;
      window.removeEventListener("online", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [change, refresh]);

  const value = useMemo(() => ({ connections, version, change, refresh }), [connections, version, change, refresh]);
  return <ConnectionsContext.Provider value={value}>{children}</ConnectionsContext.Provider>;
}

export function useConnections(): ConnectionsValue {
  const value = useContext(ConnectionsContext);
  if (!value) throw new Error("useConnections must be used inside ConnectionsProvider");
  return value;
}
