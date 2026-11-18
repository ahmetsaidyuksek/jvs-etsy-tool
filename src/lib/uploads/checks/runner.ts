// Kontrol isleri icin istemci tarafi calistirici: isleri sirayla (tek tek) Web Worker'a verir;
// Worker kurulamazsa ya da cokerse ayni isi ana is parcaciginda (engine) yapar.
import { analyzeImage, finalizeImage, type AnalyzeResult, type FinalResult } from "./engine";
import type { TrimRect } from "./pixels";
import type { RequestBody, WorkerRequest, WorkerResponse } from "./protocol";

type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void };

let worker: Worker | null = null;
let broken = false;
let seq = 0;
const pending = new Map<number, Pending>();
let chain: Promise<unknown> = Promise.resolve();

function getWorker(): Worker | null {
  if (broken || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      p.resolve(e.data);
    };
    w.onerror = () => {
      broken = true;
      worker = null;
      for (const p of pending.values()) p.reject(new Error("worker"));
      pending.clear();
    };
    worker = w;
    return w;
  } catch {
    broken = true;
    return null;
  }
}

function viaWorker(req: RequestBody): Promise<WorkerResponse> {
  const w = getWorker();
  if (!w) return Promise.reject(new Error("worker"));
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try {
      w.postMessage({ ...req, id } as WorkerRequest);
    } catch (err) {
      pending.delete(id);
      reject(err instanceof Error ? err : new Error("worker"));
    }
  });
}

/** İşleri tek sıraya dizer (aynı anda tek büyük görsel bellekte olsun). */
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = chain.then(job, job);
  chain = run.catch(() => undefined);
  return run;
}

export function analyzeFile(file: Blob): Promise<AnalyzeResult> {
  return enqueue(async () => {
    try {
      const res = await viaWorker({ type: "analyze", file });
      if (res.type === "analyze") return res.result;
      if (res.type === "error") return { ok: false as const, error: res.error };
    } catch {
      // Worker yok/çöktü: ana iş parçacığında devam.
    }
    return analyzeImage(file);
  });
}

export function finalizeFile(file: Blob, trim: TrimRect | null): Promise<FinalResult> {
  return enqueue(async () => {
    try {
      const res = await viaWorker({ type: "finalize", file, trim });
      if (res.type === "finalize") return res.result;
      if (res.type === "error") throw new Error(res.error);
    } catch (err) {
      if (!(err instanceof Error) || err.message !== "worker") throw err;
    }
    return finalizeImage(file, trim);
  });
}
