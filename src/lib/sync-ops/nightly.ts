import "server-only";
import { isDriveConnected, isEtsyConnected } from "./connections";
import { runHealthCheck, type HealthCheckResult } from "./health-check";
import { planSync } from "./registry";
import { purgeOldSyncRuns, writeSyncRun } from "./run-store";

/** Gece kontrolu (cron): yalnizca planlar hesaplanir ve kaydedilir; HICBIR SEY UYGULANMAZ. Hata atmaz. */
export async function runNightlySyncCheck(opts: { budgetMs?: number } = {}): Promise<HealthCheckResult | { error: string }> {
  try {
    const result = await runHealthCheck({
      plan: (kind) => planSync(kind),
      save: (r) => writeSyncRun({ kind: r.kind, phase: "check", trigger: "cron", status: r.status, summary: r.summary, startedAt: r.startedAt }),
      etsyConnected: isEtsyConnected,
      driveConnected: isDriveConnected,
      now: () => Date.now(),
    }, opts);
    await purgeOldSyncRuns().catch(() => 0);
    return result;
  } catch (err) {
    return { error: err instanceof Error ? err.name : "error" };
  }
}
