"use client";

import { useLayoutEffect } from "react";

// App Router retains layouts between navigations. Bind requests to the view
// rendered in this tab, never to the latest cookie written by another tab.
export function ScopeGuard({ scope }: { scope: string }) {
  useLayoutEffect(() => {
    const original = window.fetch;
    const guarded: typeof window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input, location.href);
      if (url.origin !== location.origin) return original(input, init);
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      if (method === "GET" && !headers.has("rsc") && !url.pathname.startsWith("/api/")) return original(input, init);
      headers.set("x-jvs-scope", scope);
      const response = await original(input, { ...init, headers });
      if (response.status === 409 && response.headers.has("x-jvs-stale")) {
        window.location.reload();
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
