"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createDrafts, DraftError } from "@/lib/mockup/create-drafts";
import { createDraftsSchema, type CreateDraftsInput, type CreateDraftsResult } from "@/lib/mockup/types";
import { prisma } from "@/lib/db";
import { DriveError, getAccessTokenInfo } from "@/lib/drive";
import { completeGenerated, failGenerated, finalizeRun, getRenderPlan, prepareRun, UploadError } from "@/lib/mockup/generate";
import {
  completeFileSchema,
  failFileSchema,
  finalizeRunSchema,
  prepareRunSchema,
  renderPlanSchema,
  type ActionResult,
  type FinalizeRunResult,
  type PrepareRunInput,
  type PrepareRunResult,
  type RenderPlanDTO,
  type RenderPlanInput,
} from "@/lib/mockups/types";
import { verifiedOrigin } from "@/lib/uploads/origin";

/** Secilen SKU x profil kombinasyonlarindan Etsy'ye gitmeyen yerel taslak ilanlar olusturur. */
export async function createDraftsAction(input: CreateDraftsInput): Promise<CreateDraftsResult> {
  await requireSession();
  const parsed = createDraftsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz istek." };
  try {
    const outcome = await createDrafts(parsed.data);
    const sections = await prisma.sku.findMany({
      where: { id: { in: parsed.data.skuIds } },
      select: { sectionId: true },
      distinct: ["sectionId"],
    });
    revalidatePath("/mockup");
    revalidatePath("/bulk");
    revalidatePath("/listings");
    for (const s of sections) revalidatePath(`/bolumler/${s.sectionId}`);
    return { ok: true, ...outcome };
  } catch (err) {
    if (err instanceof DraftError) return { ok: false, error: err.message };
    return { ok: false, error: "Taslaklar oluşturulamadı." };
  }
}

function failure(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof UploadError || err instanceof DriveError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: fallback };
}

/**
 * Tarayicinin Drive'dan tasarim/bos mockup dosyalarini dogrudan okumasi icin kisa omurlu erisim jetonu (yalnizca drive.file kapsami).
 * Dosya baytlari sunucudan gecmez (Vercel yanit siniri). Jeton asla loglanmaz.
 */
export async function getDriveReadTokenAction(): Promise<ActionResult<{ token: string; expiresAt: number }>> {
  await requireSession();
  try {
    const { token, expiresAt } = await getAccessTokenInfo();
    return { ok: true, data: { token, expiresAt: expiresAt.getTime() } };
  } catch (err) {
    return failure(err, "Google Drive erişim jetonu alınamadı.");
  }
}

/** Bir SKU x profil icin cizim plani girdileri (yalnizca bu kayitlara ait Drive kimlikleri). */
export async function getRenderPlanAction(input: RenderPlanInput): Promise<ActionResult<RenderPlanDTO>> {
  await requireSession();
  const parsed = renderPlanSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    return { ok: true, data: await getRenderPlan(parsed.data) };
  } catch (err) {
    return failure(err, "Mockup planı alınamadı.");
  }
}

export async function prepareMockupRunAction(input: PrepareRunInput): Promise<ActionResult<PrepareRunResult>> {
  await requireSession();
  const parsed = prepareRunSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz istek." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    return { ok: true, data: await prepareRun(parsed.data, o.origin) };
  } catch (err) {
    return failure(err, "Yükleme hazırlanamadı.");
  }
}

export async function completeMockupFileAction(input: { rowId: string; driveFileId: string }): Promise<ActionResult> {
  await requireSession();
  const parsed = completeFileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz istek." };
  try {
    await completeGenerated(parsed.data);
    return { ok: true };
  } catch (err) {
    return failure(err, "Dosya doğrulanamadı.");
  }
}

export async function failMockupFileAction(input: { rowId: string }): Promise<ActionResult> {
  await requireSession();
  const parsed = failFileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    await failGenerated(parsed.data.rowId);
  } catch {
    // En iyi caba: satir sonradan temizlenir.
  }
  return { ok: true };
}

/** Yukleme bittikten sonra taslak ilani olusturur/gunceller ve (istenirse) onceki mockup dosyalarini cope tasir. */
export async function finalizeMockupRunAction(input: { runId: string; trashPrevious: boolean }): Promise<ActionResult<FinalizeRunResult>> {
  await requireSession();
  const parsed = finalizeRunSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const data = await finalizeRun(parsed.data);
    revalidatePath("/mockup");
    revalidatePath("/bulk");
    revalidatePath("/listings");
    revalidatePath(`/listings/${data.listingId}`);
    return { ok: true, data };
  } catch (err) {
    return failure(err, "Taslak ilan oluşturulamadı.");
  }
}
