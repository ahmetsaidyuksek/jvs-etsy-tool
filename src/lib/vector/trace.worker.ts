// Web Worker: izleme arayuzu dondurmadan arka planda calisir. Ana is parcacigi `terminate()` ile iptal eder.
import { traceImage } from "./trace-core";
import type { VectorSettings } from "./options";

export type TraceRequest = { width: number; height: number; buffer: ArrayBuffer; settings: VectorSettings };
export type TraceResponse =
  | { type: "stage"; stage: "prepare" | "trace" | "finish" }
  | { type: "done"; svg: string; background: { r: number; g: number; b: number } | null }
  | { type: "error"; message: string };

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<TraceRequest>) => void) | null;
  postMessage: (m: TraceResponse) => void;
};

scope.onmessage = (e) => {
  const { width, height, buffer, settings } = e.data;
  try {
    scope.postMessage({ type: "stage", stage: "trace" });
    const { svg, info } = traceImage({ width, height, data: new Uint8ClampedArray(buffer) }, settings);
    scope.postMessage({ type: "done", svg, background: info.background });
  } catch (err) {
    scope.postMessage({ type: "error", message: err instanceof Error ? err.message : "İzleme başarısız." });
  }
};
