// Gece "salt okunur" senkron kontrolu: planlari HESAPLAR (asla uygulamaz) ve SyncRun olarak saklar.
// Planlayicilar yalnizca okur (Etsy/Drive GET); bu modul hicbir apply cagirmaz. Enjekte edilen bagimliliklar test icindir.
import { ALL_SYNC_ORDER } from "./all";
import { errorSummary, skippedSummary, statusOfPlanSummary, summarizePlan, type SkipReason, type SyncRunStatus, type SyncRunSummary } from "./runs";
import type { SyncKind, SyncPlan } from "./types";

export const ETSY_KINDS: readonly SyncKind[] = ["sections-etsy", "etsy-refs"];

export type HealthDeps = {
  plan: (kind: SyncKind) => Promise<SyncPlan>;
  save: (r: { kind: SyncKind; status: SyncRunStatus; summary: SyncRunSummary; startedAt: Date }) => Promise<void>;
  etsyConnected: () => Promise<boolean>;
  driveConnected: () => Promise<boolean>;
  now: () => number;
};

export type HealthCheckResult = { checked: number; issues: number; errors: number; skipped: number; pending: number };

function msg(err: unknown): string {
  return err instanceof Error ? err.message : "error";
}

/** Etsy/Drive baglanti durumuna gore turun neden atlandigi (yoksa null). */
function skipReason(kind: SyncKind, etsy: boolean, drive: boolean): SkipReason | null {
  if (ETSY_KINDS.includes(kind)) return etsy ? null : "etsy-not-connected";
  return drive ? null : "drive-not-connected";
}

/** Her turu sirayla kontrol eder; bir turun hatasi digerlerini durdurmaz. `budgetMs` asilirsa kalanlar "time-budget" ile atlanir. */
export async function runHealthCheck(deps: HealthDeps, opts: { budgetMs?: number; kinds?: readonly SyncKind[] } = {}): Promise<HealthCheckResult> {
  const kinds = opts.kinds ?? ALL_SYNC_ORDER;
  const deadline = deps.now() + (opts.budgetMs ?? 40_000);
  const [etsy, drive] = await Promise.all([deps.etsyConnected().catch(() => false), deps.driveConnected().catch(() => false)]);
  const res: HealthCheckResult = { checked: 0, issues: 0, errors: 0, skipped: 0, pending: 0 };
  for (const kind of kinds) {
    const startedAt = new Date(deps.now());
    const reason = skipReason(kind, etsy, drive) ?? (deps.now() > deadline ? "time-budget" : null);
    if (reason) {
      res.skipped++;
      await deps.save({ kind, status: "skipped", summary: skippedSummary(reason), startedAt }).catch(() => undefined);
      continue;
    }
    try {
      const summary = summarizePlan(await deps.plan(kind));
      const status = statusOfPlanSummary(summary);
      res.checked++;
      if (status === "issues") {
        res.issues++;
        res.pending += summary.pending;
      }
      await deps.save({ kind, status, summary, startedAt }).catch(() => undefined);
    } catch (err) {
      res.errors++;
      await deps.save({ kind, status: "error", summary: errorSummary(msg(err)), startedAt }).catch(() => undefined);
    }
  }
  return res;
}
