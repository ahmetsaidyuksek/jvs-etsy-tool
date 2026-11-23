// Senkron kayitlarinin (SyncRun) SAF ozetleme mantigi: istemci ve sunucuda kullanilabilir ("server-only" yok).
import { SYNC_ACTION_ORDER, isSelectableItem, type SyncAction, type SyncPlan, type SyncResult } from "./types";

export type SyncRunPhase = "check" | "apply";
export type SyncRunTrigger = "manual" | "cron";
export type SyncRunStatus = "ok" | "issues" | "error" | "skipped";
export type SkipReason = "etsy-not-connected" | "drive-not-connected" | "time-budget";

export type SyncRunSummary = {
  /** Bekleyen (uygulanabilir ya da dikkat gerektiren) oge sayisi */
  pending: number;
  counts: Partial<Record<SyncAction, number>>;
  warnings: number;
  applied?: number;
  failed?: number;
  error?: string;
  skipped?: SkipReason;
};

const EMPTY: SyncRunSummary = { pending: 0, counts: {}, warnings: 0 };

/** "unchanged" disindaki her oge bekleyen sayilir (bilgi amacli "eksik" ogeler dahil: dikkat gerektirir). */
export function summarizePlan(plan: SyncPlan): SyncRunSummary {
  const counts: Partial<Record<SyncAction, number>> = {};
  let pending = 0;
  for (const a of SYNC_ACTION_ORDER) {
    if (a === "unchanged") continue;
    const n = plan.counts[a] ?? 0;
    if (n > 0) {
      counts[a] = n;
      pending += n;
    }
  }
  return { pending, counts, warnings: plan.warnings.length };
}

export function statusOfPlanSummary(s: SyncRunSummary): SyncRunStatus {
  return s.pending > 0 ? "issues" : "ok";
}

export function summarizeResult(result: Pick<SyncResult, "applied" | "failed" | "warnings">): SyncRunSummary {
  return { pending: result.failed.length, counts: {}, warnings: result.warnings.length, applied: result.applied, failed: result.failed.length };
}

export function statusOfResultSummary(s: SyncRunSummary): SyncRunStatus {
  return (s.failed ?? 0) > 0 ? "issues" : "ok";
}

export function errorSummary(message: string): SyncRunSummary {
  return { ...EMPTY, error: message.slice(0, 200) };
}

export function skippedSummary(reason: SkipReason): SyncRunSummary {
  return { ...EMPTY, skipped: reason };
}

/** Planda uygulanabilir (secilebilir) oge sayisi: "Kontrol et" sonrasi bildirimler icin. */
export function selectableCount(plan: SyncPlan): number {
  return plan.items.filter(isSelectableItem).length;
}

export function parseSummary(json: string | null | undefined): SyncRunSummary {
  if (!json) return { ...EMPTY };
  try {
    const v: unknown = JSON.parse(json);
    if (!v || typeof v !== "object") return { ...EMPTY };
    const o = v as Record<string, unknown>;
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
    const counts: Partial<Record<SyncAction, number>> = {};
    if (o.counts && typeof o.counts === "object") {
      for (const a of SYNC_ACTION_ORDER) {
        const n = num((o.counts as Record<string, unknown>)[a]);
        if (n > 0) counts[a] = n;
      }
    }
    const out: SyncRunSummary = { pending: num(o.pending), counts, warnings: num(o.warnings) };
    if (typeof o.applied === "number") out.applied = num(o.applied);
    if (typeof o.failed === "number") out.failed = num(o.failed);
    if (typeof o.error === "string") out.error = o.error.slice(0, 200);
    if (o.skipped === "etsy-not-connected" || o.skipped === "drive-not-connected" || o.skipped === "time-budget") out.skipped = o.skipped;
    return out;
  } catch {
    return { ...EMPTY };
  }
}

export type RunLike = { kind: string; phase: string; status: string; startedAt: Date; summary: SyncRunSummary };

/** Tur basina en yeni kayit (baslangic zamanina gore). */
export function latestPerKind<T extends { kind: string; startedAt: Date }>(runs: readonly T[]): Map<string, T> {
  const out = new Map<string, T>();
  for (const r of runs) {
    const cur = out.get(r.kind);
    if (!cur || r.startedAt.getTime() > cur.startedAt.getTime()) out.set(r.kind, r);
  }
  return out;
}

export type HealthIssue = { kind: string; pending: number; status: SyncRunStatus; startedAt: Date };

/**
 * Gelen kutusu / merkez icin sorunlar: her turun en yeni kaydi bakilir.
 * - hata (error): sorun sayilir (pending 0 olsa da 1 olarak gosterilmez; ayri `errors` listesinde)
 * - "issues": pending > 0
 * - atlanan (skipped) ve temiz (ok) kayitlar sorun degildir.
 */
export function collectSyncIssues(runs: readonly (RunLike & { phase: string })[], kinds: readonly string[]): { issues: HealthIssue[]; errors: string[]; totalPending: number } {
  const latest = latestPerKind(runs);
  const issues: HealthIssue[] = [];
  const errors: string[] = [];
  let totalPending = 0;
  for (const kind of kinds) {
    const r = latest.get(kind);
    if (!r) continue;
    if (r.status === "error") {
      errors.push(kind);
      continue;
    }
    if (r.status === "skipped") continue;
    if (r.summary.pending > 0) {
      issues.push({ kind, pending: r.summary.pending, status: "issues", startedAt: r.startedAt });
      totalPending += r.summary.pending;
    }
  }
  return { issues, errors, totalPending };
}
