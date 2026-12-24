"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getHeaderBadgesAction } from "@/app/(dashboard)/notification-actions";
import { NotificationBell } from "./notification-bell";
import { SyncPanel } from "./sync/sync-panel";

type Badges = Awaited<ReturnType<typeof getHeaderBadgesAction>>;
const POLL_MS = 5 * 60_000;

// Both panels live under the scope-keyed shell. Never reuse pending requests
// or counts across a shop switch, sign-in or workspace change.
export function HeaderPanels() {
  const [badges, setBadges] = useState<Badges>({ unread: 0, sync: "ok" });
  const version = useRef(0);
  const update = useCallback((patch: Partial<Badges>) => {
    version.current++;
    setBadges(current => ({ ...current, ...patch }));
  }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let disposed = false;
    let running = false;
    let initial = true;
    let nextAt = Date.now() + 2_000;

    function schedule() {
      clearTimeout(timer);
      if (disposed || running || document.visibilityState !== "visible") return;
      timer = setTimeout(refresh, Math.max(0, nextAt - Date.now()));
    }

    async function refresh() {
      if (disposed || running || document.visibilityState !== "visible") return;
      running = true;
      const requestVersion = version.current;
      try {
        const fresh = await getHeaderBadgesAction(!initial);
        initial = false;
        if (!disposed && requestVersion === version.current) setBadges(fresh);
      } catch {
        // Keep the last successful values on a transient failure.
      } finally {
        running = false;
        nextAt = Date.now() + POLL_MS;
        schedule();
      }
    }

    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, []);

  return <>
    <SyncPanel status={badges.sync} onBadgeChange={update}/>
    <NotificationBell unread={badges.unread} onBadgeChange={update}/>
  </>;
}
