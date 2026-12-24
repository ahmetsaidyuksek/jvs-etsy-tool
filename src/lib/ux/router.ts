"use client";

import { useRouter as useNextRouter } from "next/navigation";
import { useMemo } from "react";
import { useTrackedTransition } from "./pending";

/** Preserve the App Router API, tracking imperative route changes as transitions. */
export function useRouter() {
  const router = useNextRouter();
  const [, start] = useTrackedTransition();
  return useMemo(() => ({
    ...router,
    push: (...args: Parameters<typeof router.push>) => start(() => router.push(...args)),
    replace: (...args: Parameters<typeof router.replace>) => start(() => router.replace(...args)),
    refresh: () => start(() => router.refresh()),
  }), [router, start]);
}
