import "../../test-support/server-only-stub";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readStep, sealStep } from "./sign-in-step";

test("signup proof stays bound to its step, browser accounts and invitation", async () => {
  const previous = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "step-state-fixture".repeat(3);
  try {
    const step = {
      email: "fixture@example.test",
      stage: "names" as const,
      proof: "opaque-proof",
      registration: true,
      revision: "current",
      invitation: "test-invite",
    };
    const token = await sealStep(step);
    assert.equal(token.includes(step.proof), false);
    assert.equal((await readStep(token, true, "current", step.invitation))?.stage, "names");
    assert.equal(await readStep(token, false, "current", step.invitation), null);
    assert.equal(await readStep(token, true, "previous", step.invitation), null);
    assert.equal(await readStep(token, true, "current", "other"), null);
    assert.equal(await readStep(token.slice(0, -5) + "xxxxx", true, "current", step.invitation), null);
  } finally {
    if (previous === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previous;
  }
});
