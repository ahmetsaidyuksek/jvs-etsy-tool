"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { EtsyApiError, EtsyNotConnectedError } from "@/lib/etsy";
import { DriveError } from "@/lib/drive";
import { SectionError } from "@/lib/sections/service";
import { SyncOpError } from "@/lib/sync-ops/define";
import { applyAllSync, applySync, planAllSync, planSync } from "@/lib/sync-ops/registry";
import { recordApplyError, recordApplyRun, recordPlanError, recordPlanRun } from "@/lib/sync-ops/run-store";
import type { AllPlan, AllResult } from "@/lib/sync-ops/all";
import { SYNC_KINDS, type SyncActionResult, type SyncPlan, type SyncResult } from "@/lib/sync-ops/types";

const inputSchema = z.object({
  kind: z.enum(SYNC_KINDS),
  scope: z.string().min(1).max(80).optional(),
});
const applySchema = inputSchema.extend({ itemIds: z.array(z.string().min(1).max(300)).max(5000) });

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (
    err instanceof SyncOpError ||
    err instanceof SectionError ||
    err instanceof DriveError ||
    err instanceof EtsyNotConnectedError ||
    err instanceof EtsyApiError
  ) {
    return { ok: false, error: err.message.slice(0, 300) };
  }
  return { ok: false, error: fallback };
}

/** Plan: yalnizca okur (Etsy/Drive GET); hicbir sey yazmaz. */
export async function planSyncAction(kind: string, scope?: string): Promise<SyncActionResult<SyncPlan>> {
  await requireSession();
  const parsed = inputSchema.safeParse({ kind, scope: scope || undefined });
  if (!parsed.success) return { ok: false, error: "Geçersiz senkron türü." };
  const startedAt = new Date();
  // Yalnizca kapsamsiz (genel) kontroller Senkron merkezine kaydedilir; kapsamli (baglamsal) kontroller durumu ezmez.
  const record = !parsed.data.scope;
  try {
    const plan = await planSync(parsed.data.kind, parsed.data.scope);
    if (record) {
      await recordPlanRun(parsed.data.kind, startedAt, plan);
      revalidatePath("/settings");
      revalidatePath("/");
    }
    return { ok: true, data: plan };
  } catch (err) {
    const res = fail(err, "Senkron planı hazırlanamadı.");
    if (record) await recordPlanError(parsed.data.kind, startedAt, res.error);
    return res;
  }
}

/** Uygula: plan sunucuda yeniden hesaplanir; yalnizca onaylanan VE hala gecerli ogeler uygulanir. */
export async function applySyncAction(kind: string, scope: string | undefined, itemIds: string[]): Promise<SyncActionResult<SyncResult>> {
  await requireSession();
  const parsed = applySchema.safeParse({ kind, scope: scope || undefined, itemIds });
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  const startedAt = new Date();
  const record = !parsed.data.scope;
  try {
    const data = await applySync(parsed.data.kind, parsed.data.scope, parsed.data.itemIds);
    if (record) await recordApplyRun(parsed.data.kind, startedAt, data);
    await logActivity({
      action: "sync.apply",
      entityType: "sync",
      label: `Senkron uygulandı: ${parsed.data.kind}`,
      details: { kind: parsed.data.kind, applied: data.applied, failed: data.failed.length },
      level: data.failed.length > 0 ? "warn" : "info",
    });
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (err) {
    const res = fail(err, "Senkron uygulanamadı.");
    if (record) await recordApplyError(parsed.data.kind, startedAt, res.error);
    return res;
  }
}

const applyAllSchema = z.object({
  selections: z.array(z.object({ kind: z.enum(SYNC_KINDS), ids: z.array(z.string().min(1).max(300)).max(5000) })).max(SYNC_KINDS.length),
});

/** Tum turlerin plani (yalnizca okur); bir turun hatasi digerlerini engellemez. */
export async function planAllSyncAction(): Promise<SyncActionResult<AllPlan>> {
  await requireSession();
  const startedAt = new Date();
  try {
    const data = await planAllSync();
    for (const o of data.outcomes) {
      if (o.plan) await recordPlanRun(o.kind, startedAt, o.plan);
      else await recordPlanError(o.kind, startedAt, o.error ?? "hata");
    }
    revalidatePath("/settings");
    revalidatePath("/");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Senkron planı hazırlanamadı.");
  }
}

/** Her tur sunucuda yeniden hesaplanir ve yeniden dogrulanir; guvenli sirayla uygulanir. */
export async function applyAllSyncAction(selections: { kind: string; ids: string[] }[]): Promise<SyncActionResult<AllResult>> {
  await requireSession();
  const parsed = applyAllSchema.safeParse({ selections });
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const startedAt = new Date();
    const data = await applyAllSync(parsed.data.selections);
    for (const o of data.outcomes) {
      if (o.result) await recordApplyRun(o.kind, startedAt, o.result);
      else await recordApplyError(o.kind, startedAt, o.error ?? "hata");
    }
    await logActivity({
      action: "sync.all",
      entityType: "sync",
      label: `Hepsini senkron et: ${data.applied} uygulandı, ${data.failed} başarısız`,
      details: { applied: data.applied, failed: data.failed, kind: data.outcomes.map((o) => o.kind) },
      level: data.failed > 0 ? "warn" : "info",
    });
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Senkron uygulanamadı.");
  }
}

/** Ust cubuktaki Senkron paneli ve Ayarlar > Senkron: tum senkronlarin son durumu. */
export async function getSyncStatusAction(): Promise<import("@/lib/sync-ops/status").SyncStatusData> {
  await requireSession();
  const { getSyncStatus } = await import("@/lib/sync-ops/status");
  return getSyncStatus();
}
