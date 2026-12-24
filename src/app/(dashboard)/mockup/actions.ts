"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activity/log";
import { getBusinessScope } from "@/lib/business-scope";
import { requireSession } from "@/lib/auth";
import { createDrafts, DraftError } from "@/lib/mockup/create-drafts";
import { createDraftsSchema, type CreateDraftsInput, type CreateDraftsResult } from "@/lib/mockup/types";
import { prisma } from "@/lib/db";
import { DriveError } from "@/lib/drive";
import { completeGenerated, failGenerated, finalizeRun, getRenderPlan, prepareRun, MockupResumeConflict, UploadError } from "@/lib/mockup/generate";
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
export async function createDraftsAction(input: CreateDraftsInput & { targetShopId: string }): Promise<CreateDraftsResult> {
  await requireSession();
  const { shop } = await getBusinessScope();
  if (!shop || shop.id !== input?.targetShopId) {
    return { ok: false, error: "The target shop changed. Reload the page and check the selected shop." };
  }
  const parsed = createDraftsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  try {
    const outcome = await createDrafts(parsed.data);
    await logActivity({
      action: "bulk.drafts",
      entityType: "listing",
      label: `Created draft listings for ${parsed.data.skuIds.length} SKU${parsed.data.skuIds.length === 1 ? "" : "s"}`,
      details: { skus: parsed.data.skuIds.length },
    });
    const sections = await prisma.sku.findMany({
      where: { id: { in: parsed.data.skuIds } },
      select: { sectionId: true },
      distinct: ["sectionId"],
    });
    revalidatePath("/mockup");
    revalidatePath("/listings");
    for (const s of sections) revalidatePath(`/sections/${s.sectionId}`);
    return { ok: true, ...outcome };
  } catch (err) {
    if (err instanceof DraftError) return { ok: false, error: err.message };
    return { ok: false, error: "Could not create drafts." };
  }
}

function failure(err: unknown, fallback: string): { ok: false; error: string; resetRun?: boolean } {
  if (err instanceof MockupResumeConflict) return { ok: false, error: err.message, resetRun: true };
  if (err instanceof UploadError || err instanceof DriveError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: fallback };
}

/** Bir SKU x profil icin cizim plani girdileri (yalnizca bu kayitlara ait Drive kimlikleri). */
export async function getRenderPlanAction(input: RenderPlanInput): Promise<ActionResult<RenderPlanDTO>> {
  await requireSession();
  const parsed = renderPlanSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  try {
    return { ok: true, data: await getRenderPlan(parsed.data) };
  } catch (err) {
    return failure(err, "Could not load the mockup plan.");
  }
}

export async function prepareMockupRunAction(input: PrepareRunInput & { targetShopId: string }): Promise<ActionResult<PrepareRunResult>> {
  await requireSession();
  const { shop } = await getBusinessScope();
  if (!shop || shop.id !== input?.targetShopId) {
    return { ok: false, error: "The target shop changed. Reload the page and check the selected shop." };
  }
  const parsed = prepareRunSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    return { ok: true, data: await prepareRun(parsed.data, o.origin) };
  } catch (err) {
    return failure(err, "Could not prepare the upload.");
  }
}

export async function completeMockupFileAction(input: { rowId: string; driveFileId: string }): Promise<ActionResult> {
  await requireSession();
  const parsed = completeFileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid request." };
  try {
    await completeGenerated(parsed.data);
    return { ok: true };
  } catch (err) {
    return failure(err, "Could not verify the file.");
  }
}

export async function failMockupFileAction(input: { rowId: string }): Promise<ActionResult> {
  await requireSession();
  const parsed = failFileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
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
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  try {
    const data = await finalizeRun(parsed.data);
    await logActivity({
      action: "upload.mockups",
      entityType: "listing",
      entityId: data.listingId,
      label: `Uploaded mockups to Drive (${data.imageCount} image${data.imageCount === 1 ? "" : "s"}, ${data.listingCreated ? "draft created" : "draft updated"})`,
      details: { images: data.imageCount, created: data.listingCreated, listings: 1 },
      level: data.warnings.length > 0 ? "warn" : "info",
    });
    revalidatePath("/mockup");
    revalidatePath("/listings");
    revalidatePath(`/listings/${data.listingId}`);
    return { ok: true, data };
  } catch (err) {
    return failure(err, "Could not create the draft listing.");
  }
}
