import { useEffect, useState } from "react";

declare const __BUILD_ID__: string;

/**
 * Whether the deployed build is the one this page is running (vite.config.ts). A new worker isn't
 * always a new version: WebKit installs one from unchanged files whenever the site's TLS certificate
 * is renewed, which used to raise the toast with nothing to update to. Unknown counts as different.
 */
const deployedIsThisBuild = () =>
  fetch("/build.txt", { cache: "no-store" })
    .then((r) => r.text())
    .then((id) => id.trim() === __BUILD_ID__, () => false);

/**
 * Registers the service worker and offers a reload once a new version is waiting. updateViaCache
 * "none" makes the browser fetch sw.js past the HTTP cache, so a deploy is noticed on the next check.
 *
 * Uses the plain service worker API rather than workbox-window, which stops listening for updates
 * once it sees one it didn't start (any found over a minute after load), so an app left open missed
 * every deploy after the first.
 */
export function UpdateToast() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
    const container = navigator.serviceWorker;
    let reloading = false;
    // Set once a different build is known to be waiting: taking it over needs no further check.
    let offered = false;
    // The generated worker never claims clients, so the controller only changes after SKIP_WAITING.
    // A worker of this same build serves the same files, so the page carries on under it.
    const onControllerChange = async () => {
      if (!offered && (await deployedIsThisBuild())) return;
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    container.addEventListener("controllerchange", onControllerChange);
    // A tapped reminder, for a window the worker couldn't navigate itself (push-sw.js).
    const onMessage = (e: MessageEvent<{ type?: string; url?: string }>) => {
      if (e.data?.type !== "navigate" || !e.data.url) return;
      const url = new URL(e.data.url, window.location.href);
      if (url.origin === window.location.origin) window.location.assign(url.href);
    };
    container.addEventListener("message", onMessage);

    let registration: ServiceWorkerRegistration | undefined;
    const offer = async (sw: ServiceWorker) => {
      // The same build again: let it take over quietly rather than sit waiting until the next launch.
      if (await deployedIsThisBuild()) return sw.postMessage({ type: "SKIP_WAITING" });
      if (sw.state !== "installed") return;
      offered = true;
      setWaiting(sw);
    };
    const watch = (sw: ServiceWorker) => {
      sw.addEventListener("statechange", () => {
        // Without a controller this is the first install, which activates on its own.
        if (sw.state === "installed" && registration?.waiting === sw && container.controller) void offer(sw);
        if (sw.state === "redundant") setWaiting((current) => (current === sw ? null : current));
      });
    };
    void container.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((reg) => {
      // Some contexts (automation that blocks workers) resolve without a registration.
      if (!reg) return;
      registration = reg;
      // A version left waiting from an earlier visit: the app has only just opened, so take it now.
      if (reg.waiting && container.controller) reg.waiting.postMessage({ type: "SKIP_WAITING" });
      if (reg.installing) watch(reg.installing);
      reg.addEventListener("updatefound", () => {
        if (reg.installing) watch(reg.installing);
      });
    }, () => undefined);

    // An installed app can stay open for days; look for a deploy whenever it comes back.
    const onVisible = () => {
      if (document.visibilityState === "visible") void registration?.update().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      container.removeEventListener("controllerchange", onControllerChange);
      container.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!waiting) return null;
  return (
    <div className="toast" role="status">
      New version available
      <button type="button" className="button--primary" onClick={() => waiting.postMessage({ type: "SKIP_WAITING" })}>
        Reload
      </button>
    </div>
  );
}
