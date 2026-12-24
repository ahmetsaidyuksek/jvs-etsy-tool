import assert from "node:assert/strict";
import { test } from "node:test";
import { createPendingRegistry } from "./pending-registry";

test("concurrent operations keep feedback active until the last one finishes", () => {
  const registry = createPendingRegistry();
  const changes: boolean[] = [];
  const unsubscribe = registry.subscribe(() => changes.push(registry.getSnapshot()));
  const first = registry.begin();
  const second = registry.begin();
  assert.equal(registry.getSnapshot(), true);
  first();
  first(); // duplicate cleanup is harmless
  assert.equal(registry.getSnapshot(), true);
  second();
  assert.equal(registry.getSnapshot(), false);
  assert.deepEqual(changes, [true, false]);
  unsubscribe();
  const third = registry.begin();
  third();
  assert.deepEqual(changes, [true, false]);
});

test("unmount / cancellation releases an entry without changing another operation", () => {
  const registry = createPendingRegistry();
  const cancel = registry.begin();
  const stillRunning = registry.begin();
  cancel();
  assert.equal(registry.getSnapshot(), true);
  stillRunning();
  assert.equal(registry.getSnapshot(), false);
});
