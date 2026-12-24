// Dosya basina kontrol durumu (istemci) ve ondan turetilen saf yardimcilar.
import type { AnalyzeResult } from "./engine";
import { evaluateQuality, type CheckIssue } from "./quality";
import type { FileRole } from "@/lib/sections/types";

export type AnalyzeOk = Extract<AnalyzeResult, { ok: true }>;

export type FileCheckState = { state: "analyzing" } | { state: "done"; a: AnalyzeOk } | { state: "error"; error: string };

/** Tekrar tespiti sonucu (kullanıcıdan karar bekler) */
export type DupInfo = { kind: "known" | "batch"; text: string };

/** Kalite kurallarından çıkan sorunlar (analiz sürerken boş). */
export function fileIssues(role: FileRole, mime: string, bytes: number, c: FileCheckState | undefined): CheckIssue[] {
  if (!c || c.state === "analyzing") return evaluateQuality({ role, mime, width: 1e6, height: 1e6, bytes, transparentShare: 1, empty: false });
  if (c.state === "error") {
    return [
      ...evaluateQuality({ role, mime, width: 1e6, height: 1e6, bytes, transparentShare: 1, empty: false }),
      { code: "analysis-failed", level: "warn", message: `Cannot check image. Decoding failed (${c.error}).` },
    ];
  }
  return evaluateQuality({ role, mime, width: c.a.width, height: c.a.height, bytes, transparentShare: c.a.transparentShare, empty: c.a.empty });
}
