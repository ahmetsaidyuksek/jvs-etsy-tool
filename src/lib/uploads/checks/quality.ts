// Dosya kalite kurallari (saf; her kural bir "sorun" uretir).
import { CHECK_CONFIG } from "./config";
import type { FileRole } from "@/lib/sections/types";

export type CheckIssue = {
  code: "resolution" | "no-alpha" | "jpeg" | "large" | "too-large" | "empty" | "analysis-failed";
  level: "warn" | "block";
  message: string;
};

export type QualityInput = {
  role: FileRole;
  mime: string;
  width: number;
  height: number;
  bytes: number;
  /** Alfa < eşik piksel oranı (0..1) */
  transparentShare: number;
  /** Hiç görünür piksel yok */
  empty: boolean;
};

const mb = (b: number) => `${Math.round(b / (1024 * 1024))} MB`;

export function meetsResolution(role: FileRole, width: number, height: number): boolean {
  const min = role !== "front" && role !== "back" ? CHECK_CONFIG.sleeveMin : CHECK_CONFIG.printMin;
  return Math.max(width, height) >= min.long && Math.min(width, height) >= min.short;
}

export function evaluateQuality(i: QualityInput): CheckIssue[] {
  const out: CheckIssue[] = [];
  if (i.bytes > CHECK_CONFIG.blockBytes) {
    out.push({ code: "too-large", level: "block", message: `Dosya çok büyük (${mb(i.bytes)}; en fazla ${mb(CHECK_CONFIG.blockBytes)}).` });
  } else if (i.bytes > CHECK_CONFIG.warnBytes) {
    out.push({ code: "large", level: "warn", message: `Çok büyük dosya (${mb(i.bytes)}); yükleme uzun sürebilir.` });
  }
  if (i.empty) {
    out.push({ code: "empty", level: "block", message: "Görsel boş (tamamen şeffaf)." });
    return out;
  }
  if (!meetsResolution(i.role, i.width, i.height)) {
    const min = i.role !== "front" && i.role !== "back" ? CHECK_CONFIG.sleeveMin : CHECK_CONFIG.printMin;
    out.push({
      code: "resolution",
      level: "warn",
      message: `Çözünürlük düşük: ${i.width}×${i.height} px (en az ${min.short}×${min.long} px önerilir).`,
    });
  }
  if (i.mime === "image/jpeg") {
    out.push({ code: "jpeg", level: "warn", message: "JPEG şeffaflık desteklemez; arka plan baskıda görünebilir." });
  } else if (i.transparentShare < CHECK_CONFIG.minTransparentShare) {
    out.push({ code: "no-alpha", level: "warn", message: "Arka plan şeffaf değil." });
  }
  return out;
}

export const countIssues = (issues: readonly CheckIssue[]) => ({
  warn: issues.filter((x) => x.level === "warn").length,
  block: issues.filter((x) => x.level === "block").length,
});
