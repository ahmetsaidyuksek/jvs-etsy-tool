"use server";

import { DESIGN_ROLES } from "@/lib/design-roles";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { EtsyApiError, EtsyNotConnectedError } from "@/lib/etsy";
import { INK_TONES } from "@/lib/profiles/types";
import {
  SectionError,
  createSection,
  deleteSection,
  ensureSectionFolder,
  renameSection,
  syncSectionsFromEtsy,
  type SyncSectionsResult,
} from "@/lib/sections/service";
import { sectionCodeSchema, sectionNameSchema } from "@/lib/sections/types";
import { deleteDesign, reorderDesigns, setDesignTone } from "@/lib/uploads/designs";
import { importDesignFiles } from "@/lib/uploads/import";
import { UploadError, deleteSku } from "@/lib/uploads/service";
import { moveSku, previewMoveSku, removeDesignFile, syncSkuDrive, updateSkuNotes, type MovePreview } from "@/lib/uploads/sku-edit";

export type ActionResult<T = undefined> = { ok: true; data?: T; warning?: string | null } | { ok: false; error: string };

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof SectionError || err instanceof UploadError || err instanceof EtsyNotConnectedError || err instanceof EtsyApiError) {
    return { ok: false, error: err.message.slice(0, 300) };
  }
  return { ok: false, error: fallback };
}

const idSchema = z.string().min(1).max(64);

function refresh(id?: string) {
  revalidatePath("/bolumler");
  revalidatePath("/mockup");
  if (id) revalidatePath(`/bolumler/${id}`);
}

/** SKU değişince bölüm listesi, SKU sayfası ve Mockup yenilenir. */
function revalidateSku() {
  revalidatePath("/bolumler", "layout");
  revalidatePath("/mockup");
}

const createSchema = z.object({ name: sectionNameSchema, code: sectionCodeSchema.optional().or(z.literal("")) });

export async function createSectionAction(input: { name: string; code?: string }): Promise<ActionResult<{ id: string }>> {
  await requireSession();
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  try {
    const res = await createSection({ name: parsed.data.name, code: parsed.data.code || undefined });
    refresh();
    return { ok: true, data: { id: res.id }, warning: res.warning };
  } catch (err) {
    return fail(err, "Bölüm oluşturulamadı.");
  }
}

const updateSchema = z.object({ id: idSchema, name: sectionNameSchema, code: sectionCodeSchema.optional().or(z.literal("")) });

export async function renameSectionAction(input: { id: string; name: string; code?: string }): Promise<ActionResult> {
  await requireSession();
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  try {
    const res = await renameSection(parsed.data.id, parsed.data.name, parsed.data.code || undefined);
    refresh(parsed.data.id);
    return { ok: true, warning: res.warning };
  } catch (err) {
    return fail(err, "Bölüm güncellenemedi.");
  }
}

export async function deleteSectionAction(id: string): Promise<ActionResult> {
  await requireSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const res = await deleteSection(parsed.data);
    refresh();
    return { ok: true, warning: res.warning };
  } catch (err) {
    return fail(err, "Bölüm silinemedi.");
  }
}

export async function createSectionFolderAction(id: string): Promise<ActionResult> {
  await requireSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    await ensureSectionFolder(parsed.data);
    refresh(parsed.data);
    return { ok: true };
  } catch (err) {
    return fail(err, "Drive klasörü oluşturulamadı.");
  }
}

export async function syncSectionsAction(): Promise<ActionResult<SyncSectionsResult>> {
  await requireSession();
  try {
    const data = await syncSectionsFromEtsy();
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Etsy bölümleri alınamadı.");
  }
}

const toneSchema = z.object({ id: idSchema, inkTone: z.enum(INK_TONES) });

/** Tasarımın mürekkep tonunu kaydeder; SKU'nun türev tonu yeniden hesaplanır. */
export async function setDesignToneAction(designId: string, inkTone: string): Promise<ActionResult> {
  await requireSession();
  const parsed = toneSchema.safeParse({ id: designId, inkTone });
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    await setDesignTone(parsed.data.id, parsed.data.inkTone);
    revalidateSku();
    return { ok: true };
  } catch (err) {
    return fail(err, "Kaydedilemedi.");
  }
}

/** Drive'daki SKU klasörünü (konum + ad) ve dosya adlarını uygulamadaki durumla eşitler. */
export async function syncDriveNamesAction(skuId: string): Promise<ActionResult> {
  await requireSession();
  const parsed = idSchema.safeParse(skuId);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const { warnings } = await syncSkuDrive(parsed.data);
    return { ok: true, warning: warnings.length ? warnings.join(" · ") : null };
  } catch (err) {
    return fail(err, "Drive adları güncellenemedi.");
  }
}

/** Tasarım sırasını değiştirir (numaralar 1..N yeniden verilir, Drive dosyaları yeniden adlandırılır). */
export async function reorderDesignsAction(skuId: string, orderedDesignIds: string[]): Promise<ActionResult> {
  await requireSession();
  const parsed = z.object({ skuId: idSchema, ids: z.array(idSchema).min(1).max(100) }).safeParse({ skuId, ids: orderedDesignIds });
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const { warnings } = await reorderDesigns(parsed.data.skuId, parsed.data.ids);
    revalidateSku();
    return { ok: true, warning: warnings.length ? warnings.join(" · ") : null };
  } catch (err) {
    return fail(err, "Sıra kaydedilemedi.");
  }
}

export async function deleteDesignAction(designId: string): Promise<ActionResult> {
  await requireSession();
  const parsed = idSchema.safeParse(designId);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const { warnings } = await deleteDesign(parsed.data);
    revalidateSku();
    return { ok: true, warning: warnings.length ? warnings.join(" · ") : null };
  } catch (err) {
    return fail(err, "Tasarım silinemedi.");
  }
}

/** İlanı olmayan tasarımı siler; Drive klasörü çöpe taşınır, SKU numarası yeniden kullanılmaz. */
export async function deleteSkuAction(skuId: string): Promise<ActionResult> {
  await requireSession();
  const parsed = idSchema.safeParse(skuId);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const { sectionId } = await deleteSku(parsed.data);
    refresh(sectionId);
    return { ok: true };
  } catch (err) {
    return fail(err, "Tasarım silinemedi.");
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
  await requireSession();
  const parsed = importDesignsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Geçersiz istek." };
  try {
    const r = await importDesignFiles(parsed.data);
    revalidateSku();
    return { ok: true, data: { added: r.added }, warning: r.warnings.length ? r.warnings.join(" · ") : null };
  } catch (err) {
    return fail(err, "Tasarımlar eklenemedi.");
  }
}

export async function updateSkuNotesAction(skuId: string, notes: string): Promise<ActionResult> {
  await requireSession();
  const parsed = z.object({ skuId: idSchema, notes: z.string().max(2000, "Not en fazla 2000 karakter olabilir.") }).safeParse({ skuId, notes });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  try {
    await updateSkuNotes(parsed.data.skuId, parsed.data.notes);
    revalidateSku();
    return { ok: true };
  } catch (err) {
    return fail(err, "Not kaydedilemedi.");
  }
}

/** Arka/kol dosyasını kaldırır (Drive dosyası çöpe taşınır). */
export async function removeDesignFileAction(skuFileId: string): Promise<ActionResult> {
  await requireSession();
  const parsed = idSchema.safeParse(skuFileId);
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    await removeDesignFile(parsed.data);
    revalidateSku();
    return { ok: true };
  } catch (err) {
    return fail(err, "Dosya kaldırılamadı.");
  }
}

const moveSchema = z.object({ skuId: idSchema, targetSectionId: idSchema });

/** SKU'yu başka bölüme taşımanın önizlemesi (yeni kod tahmini, dosya adları, ilanlar). Hiçbir şey değişmez. */
export async function previewMoveSkuAction(skuId: string, targetSectionId: string): Promise<ActionResult<MovePreview>> {
  await requireSession();
  const parsed = moveSchema.safeParse({ skuId, targetSectionId });
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    return { ok: true, data: await previewMoveSku(parsed.data.skuId, parsed.data.targetSectionId) };
  } catch (err) {
    return fail(err, "Önizleme hazırlanamadı.");
  }
}

/** SKU'yu başka bölüme taşır (yeni numara, Drive klasörü/dosya adları, uygulama ilanları). */
export async function moveSkuAction(skuId: string, targetSectionId: string): Promise<ActionResult<{ sectionId: string; newCode: string; skuId: string }>> {
  await requireSession();
  const parsed = moveSchema.safeParse({ skuId, targetSectionId });
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const r = await moveSku(parsed.data.skuId, parsed.data.targetSectionId);
    revalidateSku();
    revalidatePath("/listings", "layout");
    return { ok: true, data: { sectionId: r.sectionId, newCode: r.newCode, skuId: parsed.data.skuId }, warning: r.warnings.length ? r.warnings.join(" · ") : null };
  } catch (err) {
    return fail(err, "SKU taşınamadı.");
  }
}
