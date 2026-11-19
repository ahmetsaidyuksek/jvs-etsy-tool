"use server";

import { revalidatePath } from "next/cache";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { profileInputSchema, type ProfileInput } from "@/lib/profiles/types";
import {
  applyProfilePropagation,
  previewProfilePropagation,
  type ApplyResult,
  type PropagationPreview,
} from "@/lib/profiles/propagate-service";
import { previewProfileFromInput } from "@/lib/repositories/profiles";

export type PreviewResult = { ok: true; preview: PropagationPreview } | { ok: false; error: string };
export type ApplyActionResult = { ok: true; result: ApplyResult } | { ok: false; error: string };

function messageOf(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message.slice(0, 300) : fallback;
}

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 64;
}

/** Profil kaydedilmeden once: bagli ilanlarda neyin degisecegini hesaplar (hicbir sey yazmaz). */
export async function previewProfileSaveAction(id: string, input: ProfileInput): Promise<PreviewResult> {
  await requireSession();
  if (!validId(id)) return { ok: false, error: "Geçersiz istek." };
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değerler" };
  try {
    const dto = await previewProfileFromInput(id, input);
    if (!dto) return { ok: false, error: "Profil bulunamadı." };
    const preview = await previewProfilePropagation(id, dto);
    if (!preview) return { ok: false, error: "Profil bulunamadı." };
    return { ok: true, preview };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Önizleme hazırlanamadı.") };
  }
}

/** Kaydedilmis profile gore bagli ilanlarin farkini hesaplar (sabit gorsel/video degisiklikleri icin). */
export async function previewProfileDiffAction(id: string): Promise<PreviewResult> {
  await requireSession();
  if (!validId(id)) return { ok: false, error: "Geçersiz istek." };
  try {
    const preview = await previewProfilePropagation(id);
    if (!preview) return { ok: false, error: "Profil bulunamadı." };
    return { ok: true, preview };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Önizleme hazırlanamadı.") };
  }
}

/** Kaydedilmis profilin fiyat/varyasyon ve medya degerlerini bagli (kilitsiz) ilanlara uygular. */
export async function applyProfilePropagationAction(id: string): Promise<ApplyActionResult> {
  await requireSession();
  if (!validId(id)) return { ok: false, error: "Geçersiz istek." };
  try {
    const result = await applyProfilePropagation(id);
    if (!result) return { ok: false, error: "Profil bulunamadı." };
    await logActivity({
      action: "edit.profile_propagate",
      entityType: "profile",
      entityId: id,
      label: `Profil değerleri ${result.updated} ilana uygulandı`,
      details: { listings: result.updated, skipped: result.lockedSkipped, failed: result.blocked, updated: result.markedDirty },
    });
    revalidatePath(`/profiles/${id}`);
    revalidatePath("/listings");
    revalidatePath("/bulk");
    return { ok: true, result };
  } catch (err) {
    return { ok: false, error: messageOf(err, "İlanlar güncellenemedi.") };
  }
}
