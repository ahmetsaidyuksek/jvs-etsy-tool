import assert from "node:assert/strict";
import { test } from "node:test";
import { blockedReasons, chunkKeys, countStatuses, overallPercent, progressLabel, runQueue, selectQueue, type QueueEntry } from "./bulk-queue";

const e = (key: string, status: QueueEntry["status"], selectedCount = 2, over = false): QueueEntry => ({ key, status, selectedCount, over });

test("selectQueue: all yalnizca hazir, failed yalnizca hatali; bos/asan atlanir", () => {
  const entries = [e("a", "ready"), e("b", "failed"), e("c", "done"), e("d", "ready", 0), e("e", "ready", 3, true), e("f", "render-failed"), e("g", "ready")];
  assert.deepEqual(selectQueue(entries, "all"), ["a", "g"]);
  assert.deepEqual(selectQueue(entries, "failed"), ["b"]);
  assert.deepEqual(blockedReasons(entries), [
    { key: "d", reason: "empty" },
    { key: "e", reason: "over" },
  ]);
});

test("countStatuses sayar", () => {
  const c = countStatuses(["ready", "ready", "done", "failed"]);
  assert.equal(c.ready, 2);
  assert.equal(c.done, 1);
  assert.equal(c.failed, 1);
  assert.equal(c.uploading, 0);
});

test("progressLabel / overallPercent", () => {
  assert.equal(progressLabel(3, 12, 5, 8), "Çift 3/12 · dosya 5/8");
  assert.equal(progressLabel(1, 2, 0, 0), "Çift 1/2");
  assert.equal(overallPercent(0, 4, 2, 4), 13);
  assert.equal(overallPercent(3, 4, 4, 4), 100);
  assert.equal(overallPercent(0, 0, 0, 0), 0);
});

test("runQueue: sirayla, hatada durmaz, istisna hata sayilir", async () => {
  const order: string[] = [];
  let active = 0;
  let maxActive = 0;
  const settled: string[] = [];
  const res = await runQueue({
    keys: ["a", "b", "c", "d"],
    run: async (key) => {
      active++;
      maxActive = Math.max(maxActive, active);
      order.push(key);
      await new Promise((r) => setTimeout(r, 2));
      active--;
      if (key === "b") return { ok: false, error: "kotu" };
      if (key === "c") throw new Error("patladi");
      return { ok: true };
    },
    onSettled: (key, o) => settled.push(`${key}:${o.ok}`),
  });
  assert.deepEqual(order, ["a", "b", "c", "d"]);
  assert.equal(maxActive, 1);
  assert.deepEqual(res.done, ["a", "d"]);
  assert.deepEqual(res.failed, [
    { key: "b", error: "kotu" },
    { key: "c", error: "patladi" },
  ]);
  assert.deepEqual(settled, ["a:true", "b:false", "c:false", "d:true"]);
});

test("runQueue: durdurma sonraki ciftleri atlar; hatalilari tekrar dene yalnizca hatalilari secer", async () => {
  const signal = { aborted: false };
  const res = await runQueue({
    keys: ["a", "b", "c"],
    signal,
    run: async (key) => {
      if (key === "a") signal.aborted = true;
      return { ok: true };
    },
  });
  assert.deepEqual(res.done, ["a"]);
  assert.deepEqual(res.skipped, ["b", "c"]);

  const first = await runQueue({ keys: ["x", "y", "z"], run: async (k) => (k === "y" ? { ok: false, error: "h" } : { ok: true }) });
  const entries = ["x", "y", "z"].map((k) => e(k, first.failed.some((f) => f.key === k) ? "failed" : "done"));
  assert.deepEqual(selectQueue(entries, "failed"), ["y"]);
});

test("chunkKeys: listeyi parcalara boler", () => {
  assert.deepEqual(chunkKeys([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunkKeys([], 3), []);
  assert.deepEqual(chunkKeys([1, 2], 0), [[1], [2]]);
});
