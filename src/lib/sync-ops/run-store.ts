import "server-only";
import { prisma } from "@/lib/db";
import { SYNC_KINDS } from "./types";
import {
  collectSyncIssues,
  errorSummary,
  parseSummary,
  statusOfPlanSummary,
  statusOfResultSummary,
  summarizePlan,
  summarizeResult,
  type RunLike,
  type SyncRunPhase,
  type SyncRunStatus,
  type SyncRunSummary,
  type SyncRunTrigger,
} from "./runs";
import type { SyncKind, SyncPlan, SyncResult } from "./types";

const KEEP_DAYS = 90;

export type SyncRunRow = RunLike & { id: string; trigger: string; finishedAt: Date | null; kind: SyncKind };

export async function writeSyncRun(args: {
  kind: SyncKind;
  phase: SyncRunPhase;
  trigger: SyncRunTrigger;
  status: SyncRunStatus;
  summary: SyncRunSummary;
  startedAt: Date;
}): Promise<void> {
  await prisma.syncRun.create({
    data: {
      kind: args.kind,
      phase: args.phase,
      trigger: args.trigger,
      status: args.status,
      summary: JSON.stringify(args.summary),
      startedAt: args.startedAt,
      finishedAt: new Date(),
    },
  });
}

/** Kayit asla ana islemi bozmaz: hata yutulur. */
async function safe(fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch {
    // kayit basarisizligi senkronu etkilemez
  }
}

export const recordPlanRun = (kind: SyncKind, startedAt: Date, plan: SyncPlan) =>
  safe(async () => {
    const summary = summarizePlan(plan);
    await writeSyncRun({ kind, phase: "check", trigger: "manual", status: statusOfPlanSummary(summary), summary, startedAt });
  });

export const recordPlanError = (kind: SyncKind, startedAt: Date, message: string) =>
  safe(() => writeSyncRun({ kind, phase: "check", trigger: "manual", status: "error", summary: errorSummary(message), startedAt }));

export const recordApplyRun = (kind: SyncKind, startedAt: Date, result: SyncResult) =>
  safe(async () => {
    const summary = summarizeResult(result);
    await writeSyncRun({ kind, phase: "apply", trigger: "manual", status: statusOfResultSummary(summary), summary, startedAt });
  });

export const recordApplyError = (kind: SyncKind, startedAt: Date, message: string) =>
  safe(() => writeSyncRun({ kind, phase: "apply", trigger: "manual", status: "error", summary: errorSummary(message), startedAt }));

function asRow(r: { id: string; kind: string; phase: string; trigger: string; status: string; summary: string; startedAt: Date; finishedAt: Date | null }): SyncRunRow {
  return { id: r.id, kind: r.kind as SyncKind, phase: r.phase, trigger: r.trigger, status: r.status, summary: parseSummary(r.summary), startedAt: r.startedAt, finishedAt: r.finishedAt };
}

/** Her tur icin en yeni kayit. */
export async function getLatestRuns(): Promise<Map<SyncKind, SyncRunRow>> {
  const out = new Map<SyncKind, SyncRunRow>();
  for (const kind of SYNC_KINDS) {
    const r = await prisma.syncRun.findFirst({ where: { kind }, orderBy: { startedAt: "desc" } });
    if (r) out.set(kind, asRow(r));
  }
  return out;
}

/** Gelen kutusu icin: bekleyen senkron sorunlari. */
export async function getSyncIssues(): Promise<{ issues: { kind: string; pending: number }[]; errors: string[]; totalPending: number }> {
  const latest = await getLatestRuns();
  const r = collectSyncIssues([...latest.values()], SYNC_KINDS);
  return { issues: r.issues.map((i) => ({ kind: i.kind, pending: i.pending })), errors: r.errors, totalPending: r.totalPending };
}

/** Eski kayitlari temizler (gece cron'u). */
export async function purgeOldSyncRuns(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  return (await prisma.syncRun.deleteMany({ where: { startedAt: { lt: cutoff } } })).count;
}
