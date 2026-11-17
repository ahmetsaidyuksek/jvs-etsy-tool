"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { EtsyApiError, EtsyNotConnectedError } from "@/lib/etsy";
import { INK_TONES } from "@/lib/profiles/types";
import { setSkuDisplayName, setSkuInkTone } from "@/lib/repositories/skus";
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
import { UploadError, deleteSku } from "@/lib/uploads/service";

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

export async function setSkuInkToneAction(skuId: string, inkTone: string): Promise<ActionResult> {
  await requireSession();
  const parsed = toneSchema.safeParse({ id: skuId, inkTone });
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const ok = await setSkuInkTone(parsed.data.id, parsed.data.inkTone);
    if (!ok) return { ok: false, error: "Tasarım bulunamadı." };
    return { ok: true };
  } catch (err) {
    return fail(err, "Kaydedilemedi.");
  }
}

const nameSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1, "Ad boş olamaz").max(200, "Ad en fazla 200 karakter olabilir"),
});

export async function renameSkuAction(skuId: string, name: string): Promise<ActionResult> {
  await requireSession();
  const parsed = nameSchema.safeParse({ id: skuId, name });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  try {
    const ok = await setSkuDisplayName(parsed.data.id, parsed.data.name);
    if (!ok) return { ok: false, error: "Tasarım bulunamadı." };
    return { ok: true };
  } catch (err) {
    return fail(err, "Kaydedilemedi.");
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
