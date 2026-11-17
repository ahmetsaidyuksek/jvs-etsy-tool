"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { DriveError, isDriveConfigured } from "@/lib/drive/client";
import { syncAll, syncDesigns, type DesignSyncCounts, type SyncAllResult } from "@/lib/drive/sync";
import { INK_TONES } from "@/lib/profiles/types";
import { setDesignDisplayName, setDesignInkTone } from "@/lib/repositories/designs";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof DriveError) return { ok: false, error: err.message };
  const message = err instanceof Error && err.message ? err.message : fallback;
  return { ok: false, error: message.slice(0, 300) };
}

const idSchema = z.string().min(1).max(64);

export async function syncAllAction(): Promise<ActionResult<SyncAllResult>> {
  await requireSession();
  if (!isDriveConfigured()) return { ok: false, error: "Google Drive yapılandırılmamış." };
  try {
    const data = await syncAll();
    revalidatePath("/niches", "layout");
    revalidatePath("/settings");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Senkronizasyon başarısız.");
  }
}

export async function syncNicheAction(nicheId: string): Promise<ActionResult<DesignSyncCounts>> {
  await requireSession();
  const id = idSchema.safeParse(nicheId);
  if (!id.success) return { ok: false, error: "Geçersiz istek." };
  if (!isDriveConfigured()) return { ok: false, error: "Google Drive yapılandırılmamış." };
  try {
    const data = await syncDesigns(id.data);
    revalidatePath("/niches", "layout");
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Senkronizasyon başarısız.");
  }
}

const toneSchema = z.object({ id: idSchema, inkTone: z.enum(INK_TONES) });

export async function setDesignInkToneAction(designId: string, inkTone: string): Promise<ActionResult> {
  await requireSession();
  const parsed = toneSchema.safeParse({ id: designId, inkTone });
  if (!parsed.success) return { ok: false, error: "Geçersiz değer." };
  try {
    const ok = await setDesignInkTone(parsed.data.id, parsed.data.inkTone);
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

export async function renameDesignAction(designId: string, name: string): Promise<ActionResult> {
  await requireSession();
  const parsed = nameSchema.safeParse({ id: designId, name });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz değer." };
  try {
    const ok = await setDesignDisplayName(parsed.data.id, parsed.data.name);
    if (!ok) return { ok: false, error: "Tasarım bulunamadı." };
    return { ok: true };
  } catch (err) {
    return fail(err, "Kaydedilemedi.");
  }
}
