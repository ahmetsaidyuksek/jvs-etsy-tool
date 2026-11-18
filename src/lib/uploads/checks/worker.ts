// Web Worker girisi: agir gorsel isleri ana is parcacigini bloklamasin diye burada calisir.
import { analyzeImage, finalizeImage } from "./engine";
import type { WorkerRequest, WorkerResponse } from "./protocol";

const scope = self as unknown as {
  postMessage(message: WorkerResponse): void;
  addEventListener(type: "message", cb: (e: MessageEvent<WorkerRequest>) => void): void;
};

scope.addEventListener("message", (e) => {
  const req = e.data;
  void (async () => {
    try {
      if (req.type === "analyze") scope.postMessage({ id: req.id, type: "analyze", result: await analyzeImage(req.file) });
      else scope.postMessage({ id: req.id, type: "finalize", result: await finalizeImage(req.file, req.trim) });
    } catch (err) {
      scope.postMessage({ id: req.id, type: "error", error: err instanceof Error ? err.message : "Bilinmeyen hata" });
    }
  })();
});
