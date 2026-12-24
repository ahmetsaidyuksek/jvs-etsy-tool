"use client";

import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { createPendingRegistry } from "./pending-registry";

const registry = createPendingRegistry();
const idle = () => false;

/** Track actual React/async work, including cleanup on interruption or unmount. */
export function usePendingFeedback(pending: boolean) {
  useEffect(() => {
    if (pending) return registry.begin();
  }, [pending]);
}

export function useGlobalPending() {
  return useSyncExternalStore(registry.subscribe, registry.getSnapshot, idle);
}

export function useTrackedTransition() {
  const transition = useTransition();
  usePendingFeedback(transition[0]);
  return transition;
}

/** Same state setter as useState; only the busy display is shared. */
export function useBusyState(initial: boolean) {
  const state = useState(initial);
  usePendingFeedback(state[0]);
  return state;
}
