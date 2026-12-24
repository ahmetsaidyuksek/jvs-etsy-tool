"use server";

import { DESIGN_ROLES } from "@/lib/design-roles";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { EtsyApiError, EtsyNotConnectedError } from "@/lib/etsy";
import { INK_TONES } from "@/lib/profiles/types";
import {
  SectionError,
  createSection,
  ensureSectionFolder,
  renameSection,
} from "@/lib/sections/service";
import { sectionCodeSchema, sectionNameSchema } from "@/lib/sections/types";
import { TagLibraryError, setSectionTags } from "@/lib/tags/service";
import { reorderDesigns, setDesignPerson, setDesignTone } from "@/lib/uploads/designs";
import { importDesignFiles } from "@/lib/uploads/import";
import { serverError, tr } from "@/lib/i18n/server-errors";
import type { TranslationKey } from "@/lib/i18n/types";
import { UploadError } from "@/lib/uploads/service";
import { moveSku, previewMoveSku, removeDesignFile, syncSkuDrive, updateSkuNotes, type MovePreview } from "@/lib/uploads/sku-edit";

export type ActionResult<T = undefined> = { ok: true; data?: T; warning?: string | null } | { ok: false; error: string };

async function fail(err: unknown, key: TranslationKey): Promise<{ ok: false; error: string }> {
  if (err instanceof SectionError || err instanceof TagLibraryError || err instanceof UploadError || err instanceof EtsyNotConnectedError || err instanceof EtsyApiError) {
    return { ok: false, error: await serverError(err, key) };
  }
  return { ok: false, error: await tr(key) };
}

const idSchema = z.string().min(1).max(64);

function refresh(id?: string) {
  revalidatePath("/sections");
  revalidatePath("/designs");
  revalidatePath("/mockup");
  if (id) revalidatePath(`/sections/${id}`);
}

/** SKU değişince bölüm listesi, SKU sayfası ve Mockup yenilenir. */
function revalidateSku() {
  revalidatePath("/sections", "layout");
  revalidatePath("/mockup");
}

const createSchema = z.object({ name: sectionNameSchema, code: sectionCodeSchema.optional().or(z.literal("")), categoryId: z.string().max(64).optional() });

export async function createSectionAction(input: { name: string; code?: string; categoryId?: string }): Promise<ActionResult<{ id: string }>> {
  await requireOwnerWorkspaceSession();
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? (await tr("srv.invalidValue")) };
  try {
    const res = await createSection({ name: parsed.data.name, code: parsed.data.code || undefined, categoryId: parsed.data.categoryId || null });
    refresh();
    return { ok: true, data: { id: res.id }, warning: res.warning };
  } catch (err) {
    return await fail(err, "srv.section.createFailed");
  }
}

const updateSchema = z.object({ id: idSchema, name: sectionNameSchema, code: sectionCodeSchema.optional().or(z.literal("")) });

export async function renameSectionAction(input: { id: string; name: string; code?: string }): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? (await tr("srv.invalidValue")) };
  try {
    const res = await renameSection(parsed.data.id, parsed.data.name, parsed.data.code || undefined);
    refresh(parsed.data.id);
    return { ok: true, warning: res.warning };
  } catch (err) {
    return await fail(err, "srv.section.updateFailed");
  }
}

export async function createSectionFolderAction(id: string): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidValue")) };
  try {
    await ensureSectionFolder(parsed.data);
    refresh(parsed.data);
    return { ok: true };
  } catch (err) {
    return await fail(err, "srv.section.driveFolderFailed");
  }
}

const toneSchema = z.object({ id: idSchema, inkTone: z.enum(INK_TONES) });

/** Tasarımın mürekkep tonunu kaydeder; SKU'nun türev tonu yeniden hesaplanır. */
export async function setDesignToneAction(designId: string, inkTone: string): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = toneSchema.safeParse({ id: designId, inkTone });
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidValue")) };
  try {
    await setDesignTone(parsed.data.id, parsed.data.inkTone);
    revalidateSku();
    return { ok: true };
  } catch (err) {
    return fail(err, "srv.section.saveFailed");
  }
}

/** Tasarımın kişisini kaydeder (çok kişili mockup'lar için). */
export async function setDesignPersonAction(designId: string, person: string): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ id: idSchema, person: z.string().max(20) }).safeParse({ id: designId, person });
  if (!parsed.success) return { ok: false, error: await tr("srv.invalidValue") };
  try {
    await setDesignPerson(parsed.data.id, parsed.data.person);
    revalidateSku();
    return { ok: true };
  } catch (err) {
    return fail(err, "srv.section.saveFailed");
  }
}

/** Drive'daki SKU klasörünü (konum + ad) ve dosya adlarını uygulamadaki durumla eşitler. */
export async function syncDriveNamesAction(skuId: string): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = idSchema.safeParse(skuId);
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidValue")) };
  try {
    const { warnings } = await syncSkuDrive(parsed.data);
    return { ok: true, warning: warnings.length ? warnings.join(" · ") : null };
  } catch (err) {
    return await fail(err, "srv.section.driveNamesFailed");
  }
}

/** Tasarım sırasını değiştirir (numaralar 1..N yeniden verilir, Drive dosyaları yeniden adlandırılır). */
export async function reorderDesignsAction(skuId: string, orderedDesignIds: string[]): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ skuId: idSchema, ids: z.array(idSchema).min(1).max(100) }).safeParse({ skuId, ids: orderedDesignIds });
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidValue")) };
  try {
    const { warnings } = await reorderDesigns(parsed.data.skuId, parsed.data.ids);
    revalidateSku();
    return { ok: true, warning: warnings.length ? warnings.join(" · ") : null };
  } catch (err) {
    return await fail(err, "srv.section.orderFailed");
  }
}

const importDesignsSchema = z.object({
  skuId: idSchema,
  moveIntoFolder: z.boolean(),
  files: z
    .array(
      z.object({
        driveFileId: z.string().regex(/^[A-Za-z0-9_-]{10,200}$/),
        designNumber: z.number().int().min(1).max(999),
        role: z.enum(DESIGN_ROLES),
      }),
    )
    .min(1)
    .max(90),
});

/** Drive Picker ile secilen dosyalari SKU'ya tasarim olarak baglar (dosya adlari kurala gore duzenlenir). */
export async function importDesignFilesAction(input: z.input<typeof importDesignsSchema>): Promise<ActionResult<{ added: number }>> {
  await requireOwnerWorkspaceSession();
  const parsed = importDesignsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidRequest")) };
  try {
    const r = await importDesignFiles(parsed.data);
    await logActivity({
      action: "upload.import",
      entityType: "sku",
      entityId: parsed.data.skuId,
      label: `Added ${r.added} design file${r.added === 1 ? "" : "s"} from Drive`,
      details: { files: r.added },
    });
    revalidateSku();
    return { ok: true, data: { added: r.added }, warning: r.warnings.length ? r.warnings.join(" · ") : null };
  } catch (err) {
    return await fail(err, "srv.section.designsFailed");
  }
}

export async function updateSkuNotesAction(skuId: string, notes: string): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ skuId: idSchema, notes: z.string().max(2000, "Notes cannot exceed 2,000 characters.") }).safeParse({ skuId, notes });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? (await tr("srv.invalidValue")) };
  try {
    await updateSkuNotes(parsed.data.skuId, parsed.data.notes);
    revalidateSku();
    return { ok: true };
  } catch (err) {
    return fail(err, "srv.section.notesFailed");
  }
}

/** Arka/kol dosyasını kaldırır (Drive dosyası çöpe taşınır). */
export async function removeDesignFileAction(skuFileId: string): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = idSchema.safeParse(skuFileId);
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidValue")) };
  try {
    await removeDesignFile(parsed.data);
    revalidateSku();
    return { ok: true };
  } catch (err) {
    return await fail(err, "srv.section.fileRemoveFailed");
  }
}

const moveSchema = z.object({ skuId: idSchema, targetSectionId: idSchema });

/** SKU'yu başka bölüme taşımanın önizlemesi (yeni kod tahmini, dosya adları, ilanlar). Hiçbir şey değişmez. */
export async function previewMoveSkuAction(skuId: string, targetSectionId: string): Promise<ActionResult<MovePreview>> {
  await requireOwnerWorkspaceSession();
  const parsed = moveSchema.safeParse({ skuId, targetSectionId });
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidValue")) };
  try {
    return { ok: true, data: await previewMoveSku(parsed.data.skuId, parsed.data.targetSectionId) };
  } catch (err) {
    return await fail(err, "srv.section.previewFailed");
  }
}

/** SKU'yu başka bölüme taşır (yeni numara, Drive klasörü/dosya adları, uygulama ilanları). */
export async function moveSkuAction(skuId: string, targetSectionId: string): Promise<ActionResult<{ sectionId: string; newCode: string; skuId: string }>> {
  await requireOwnerWorkspaceSession();
  const parsed = moveSchema.safeParse({ skuId, targetSectionId });
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidValue")) };
  try {
    const r = await moveSku(parsed.data.skuId, parsed.data.targetSectionId);
    await logActivity({
      action: "edit.sku_move",
      entityType: "sku",
      entityId: parsed.data.skuId,
      label: `Moved SKU ${r.oldCode} → ${r.newCode}`,
      details: { from: r.oldCode, to: r.newCode, sectionId: r.sectionId, warnings: r.warnings.length },
      level: r.warnings.length ? "warn" : "info",
    });
    revalidateSku();
    revalidatePath("/listings", "layout");
    return { ok: true, data: { sectionId: r.sectionId, newCode: r.newCode, skuId: parsed.data.skuId }, warning: r.warnings.length ? r.warnings.join(" · ") : null };
  } catch (err) {
    return await fail(err, "srv.section.skuMoveFailed");
  }
}

/** Bölümün etiket kütüphanesini kaydeder (Etsy kuralları sunucuda doğrulanır). Mevcut ilanlara dokunmaz. */
export async function updateSectionTagsAction(sectionId: string, tags: string[]): Promise<ActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ id: idSchema, tags: z.array(z.string().max(200)).max(50) }).safeParse({ id: sectionId, tags });
  if (!parsed.success) return { ok: false, error: (await tr("srv.invalidValue")) };
  try {
    const found = await setSectionTags(parsed.data.id, parsed.data.tags);
    if (!found) return { ok: false, error: (await tr("srv.sectionNotFound")) };
    refresh(parsed.data.id);
    return { ok: true };
  } catch (err) {
    return fail(err, "srv.section.tagsSaveFailed");
  }
}
