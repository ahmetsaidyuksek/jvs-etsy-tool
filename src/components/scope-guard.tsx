"use client";

import { useLayoutEffect } from "react";

// App Router retains layouts between navigations. Bind requests to the view
// rendered in this tab, never to the latest cookie written by another tab.
export function ScopeGuard({ scope }: { scope: string }) {
  useLayoutEffect(() => {
    const original = window.fetch;
    let reloading = false;
    const guarded: typeof window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.origin !== location.origin) return original(input, init);
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (method === "GET" && !headers.has("rsc") && !url.pathname.startsWith("/api/")) return original(input, init);
      const action = method.toUpperCase() === "POST" && headers.has("next-action");
      headers.set(action ? "x-jvs-action-scope" : "x-jvs-scope", scope);
      const response = await original(input, { ...init, headers });
      if (response.status === 409 && response.headers.has("x-jvs-stale")) {
        // Next handles navigation responses. Background reads must never
        // discard the current form or make an obsolete shell reload a new one.
        if (method === "GET" || method === "HEAD") return response;
        if (!reloading && window.fetch === guarded) {
          reloading = true;
          window.location.reload();
        }
        throw new Error("Shop selection changed");
      }
      return response;
    };
    window.fetch = guarded;
    return () => {
      if (window.fetch === guarded) window.fetch = original;
    };
  }, [scope]);
  return null;
}
