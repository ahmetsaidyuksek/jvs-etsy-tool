// Ana is parcacigi <-> Web Worker mesaj tipleri.
import type { AnalyzeResult, FinalResult } from "./engine";
import type { TrimRect } from "./pixels";

export type RequestBody = { type: "analyze"; file: Blob } | { type: "finalize"; file: Blob; trim: TrimRect | null };
export type WorkerRequest = RequestBody & { id: number };

export type WorkerResponse =
  | { id: number; type: "analyze"; result: AnalyzeResult }
  | { id: number; type: "finalize"; result: FinalResult }
  | { id: number; type: "error"; error: string };
