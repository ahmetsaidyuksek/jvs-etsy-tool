/** A shared, reference-counted busy signal. Each operation releases only its own entry. */
export function createPendingRegistry() {
  const active = new Set<symbol>();
  const listeners = new Set<() => void>();
  const publish = () => listeners.forEach((listener) => listener());
  return {
    getSnapshot: () => active.size > 0,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    begin() {
      const token = Symbol();
      const wasIdle = active.size === 0;
      active.add(token);
      if (wasIdle) publish();
      return () => {
        if (active.delete(token) && active.size === 0) publish();
      };
    },
  };
}
