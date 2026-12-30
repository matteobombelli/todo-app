import { CalendarDays, CloudOff, ListTodo, Plus, RefreshCw, Settings, Target, TriangleAlert } from "lucide-react";
import { createContext, useContext, useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router";
import { useAuth } from "./auth/AuthProvider";
import { ConnectionsProvider } from "./connections/ConnectionsProvider";
import { IconButton } from "./components/IconButton";
import { setNavDirection } from "./components/motion";
import { Spinner } from "./components/Spinner";
import { UndoToast } from "./components/UndoToast";
import { badgeCount } from "../shared/items";
import { useData, useNow } from "./data/hooks";
import { startSyncLoop, store } from "./data/instance";
import { refreshPush } from "./push";
import { SettingsModal } from "./SettingsModal";
import { ListEditor } from "./todo/ListEditor";
import { ListRows } from "./todo/ListRows";

function SyncIndicator() {
  const { status, pending } = useData();
  const label =
    status === "offline"
      ? `Offline${pending ? `, ${pending} change${pending === 1 ? "" : "s"} waiting` : ""}`
      : status === "error"
        ? "Sync failed, retrying"
        : null;
  if (status === "syncing") return <RefreshCw className="sync-indicator sync-indicator--busy" size={16} aria-label="Syncing" />;
  if (!label) return null;
  const Icon = status === "offline" ? CloudOff : TriangleAlert;
  return (
    <span className="sync-indicator" title={label}>
      <Icon size={16} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}

function Tabs({ className }: { className: string }) {
  return (
    <nav className={className} aria-label="Sections">
      <NavLink to="/todo" className="tab" viewTransition onClick={() => setNavDirection("tab")}>
        <ListTodo size={20} aria-hidden="true" />
        <span>Todo</span>
      </NavLink>
      <NavLink to="/calendar" className="tab" viewTransition onClick={() => setNavDirection("tab")}>
        <CalendarDays size={20} aria-hidden="true" />
        <span>Calendar</span>
      </NavLink>
      <NavLink to="/goals" className="tab" viewTransition onClick={() => setNavDirection("tab")}>
        <Target size={20} aria-hidden="true" />
        <span>Goals</span>
      </NavLink>
    </nav>
  );
}

const OpenSettings = createContext<() => void>(() => undefined);

/**
 * Sync status and Settings for a top-level page's navigation bar on phones, where there is no header
 * (wider screens have them in the header or sidebar).
 */
export function ShellActions() {
  const openSettings = useContext(OpenSettings);
  return (
    <div className="shell-actions">
      <IconButton icon={Settings} label="Settings" onClick={openSettings} />
      <SyncIndicator />
    </div>
  );
}

/** Wide screens only: the tabs, every list, and sync status and settings at the bottom. */
function Sidebar({ onSettings }: { onSettings: () => void }) {
  const { user } = useAuth();
  const [creating, setCreating] = useState(false);
  return (
    <aside className="sidebar">
      <span className="sidebar__brand">Todo</span>
      <Tabs className="tabs tabs--side" />
      <div className="sidebar__heading">
        <h2>Lists</h2>
        <IconButton icon={Plus} label="New list" onClick={() => setCreating(true)} />
      </div>
      <div className="sidebar__lists">
        <ListRows compact />
      </div>
      <div className="sidebar__footer">
        <span className="sidebar__user">{user?.email}</span>
        <SyncIndicator />
        <IconButton icon={Settings} label="Settings" onClick={onSettings} />
      </div>
      {creating && <ListEditor list={null} onClose={() => setCreating(false)} />}
    </aside>
  );
}

/**
 * Keeps the app icon's badge current while the app is open; a reminder push sets it otherwise
 * (push-sw.js). Setting 0 clears it. Not every browser has badges. Its own component so the
 * minute tick doesn't re-render the shell.
 */
function AppBadge() {
  const { loaded, tables } = useData();
  const today = useNow().date;
  const due = badgeCount(Object.values(tables.items), today);
  useEffect(() => {
    if (loaded) void navigator.setAppBadge?.(due).catch(() => undefined);
  }, [loaded, due]);
  // Signing out leaves no count behind.
  useEffect(() => () => void navigator.clearAppBadge?.().catch(() => undefined), []);
  return null;
}

/** The signed-in app: loads the user's mirror, keeps it synced, and lays out the tabs. */
export default function Shell() {
  const { user } = useAuth();
  const { loaded } = useData();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const userId = user!.id;

  // Back and forward buttons replay a route's view transition; they should slide the way back does.
  useEffect(() => {
    const onPop = () => setNavDirection("pop");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let cancelled = false;
    void store.load(userId).then(() => {
      if (!cancelled) stop = startSyncLoop();
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [userId]);

  useEffect(() => {
    refreshPush().catch(() => undefined);
  }, [userId]);

  return (
    <OpenSettings.Provider value={() => setSettingsOpen(true)}>
      <AppBadge />
      <div className="shell">
        {loaded && <Sidebar onSettings={() => setSettingsOpen(true)} />}
        <div className="shell__content">
          <header className="app-header">
            <span className="app-header__brand">Todo</span>
            <Tabs className="tabs tabs--top" />
            <div className="app-header__end">
              <SyncIndicator />
              <IconButton icon={Settings} label="Settings" onClick={() => setSettingsOpen(true)} />
            </div>
          </header>
          <main className="shell__main">
            {loaded ? (
              <ConnectionsProvider key={userId}>
                <Outlet />
              </ConnectionsProvider>
            ) : (
              <Spinner />
            )}
          </main>
          <Tabs className="tabs tabs--bottom" />
        </div>
        <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        <UndoToast />
      </div>
    </OpenSettings.Provider>
  );
}
