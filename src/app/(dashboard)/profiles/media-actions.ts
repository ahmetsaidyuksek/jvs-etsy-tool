"use server";

import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { importBlankMockups, importProfileMedia, type ImportResult } from "@/lib/profile-media/import";
import { requestOrigin, verifiedOrigin } from "@/lib/uploads/origin";
import {
  UploadError,
  applyBoxesToMockups,
  completeMedia,
  failMedia,
  getProfileMediaState,
  moveMedia,
  prepareMedia,
  retryMedia,
  setFixedPhotosPosition,
  updateMockup,
} from "@/lib/profile-media/service";
import {
  FIXED_PHOTO_POSITIONS,
  MEDIA_KINDS,
  driveIdSchema,
  mediaIdSchema,
  prepareMediaSchema,
  type MediaKind,
  type PrepareMediaInput,
  type ProfileMediaState,
} from "@/lib/profile-media/types";
import { MAX_PRINT_AREAS, type PrintArea } from "@/lib/mockups/geometry";
import { printAreaSchema, selectionSchema } from "@/lib/profile-media/types";

export type MediaResult<T = ProfileMediaState> = { ok: true; data: T } | { ok: false; error: string };

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof UploadError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: fallback };
}

const kindSchema = z.enum(MEDIA_KINDS);
const issue = (e: z.ZodError) => e.issues[0]?.message ?? "Geçersiz değer.";

/** Tek dosya icin satir + Drive yukleme oturumu. Baytlar tarayicidan dogrudan Google'a gider. */
export async function prepareMediaUploadAction(
  input: PrepareMediaInput,
): Promise<MediaResult<{ id: string; kind: MediaKind; fileName: string; uploadUrl: string }>> {
  await requireSession();
  const parsed = prepareMediaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    return { ok: true, data: await prepareMedia(input, o.origin) };
  } catch (err) {
    return fail(err, "Yükleme hazırlanamadı.");
  }
}

export async function completeMediaUploadAction(input: { kind: MediaKind; id: string; driveFileId: string }): Promise<MediaResult> {
  await requireSession();
  const parsed = z.object({ kind: kindSchema, id: mediaIdSchema, driveFileId: driveIdSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    return { ok: true, data: await completeMedia(parsed.data.kind, parsed.data.id, parsed.data.driveFileId) };
  } catch (err) {
    return fail(err, "Dosya doğrulanamadı.");
  }
}

export async function failMediaUploadAction(kind: MediaKind, id: string): Promise<{ ok: boolean }> {
  await requireSession();
  const parsed = z.object({ kind: kindSchema, id: mediaIdSchema }).safeParse({ kind, id });
  if (!parsed.success) return { ok: false };
  await failMedia(parsed.data.kind, parsed.data.id).catch(() => undefined);
  return { ok: true };
}

export async function retryMediaUploadAction(kind: MediaKind, id: string): Promise<MediaResult<{ uploadUrl: string }>> {
  await requireSession();
  const parsed = z.object({ kind: kindSchema, id: mediaIdSchema }).safeParse({ kind, id });
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  const origin = await requestOrigin();
  if (!origin) return { ok: false, error: "İstek kaynağı belirlenemedi." };
  try {
    return { ok: true, data: await retryMedia(parsed.data.kind, parsed.data.id, origin) };
  } catch (err) {
    return fail(err, "Yeniden deneme başlatılamadı.");
  }
}

export async function moveMediaAction(kind: "photo" | "mockup", id: string, dir: "up" | "down"): Promise<MediaResult> {
  await requireSession();
  const parsed = z.object({ kind: z.enum(["photo", "mockup"]), id: mediaIdSchema, dir: z.enum(["up", "down"]) }).safeParse({ kind, id, dir });
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    return { ok: true, data: await moveMedia(parsed.data.kind, parsed.data.id, parsed.data.dir) };
  } catch (err) {
    return fail(err, "Sıra değiştirilemedi.");
  }
}

const mockupPatchSchema = z.object({
  colorValue: z.string().min(1).max(100).optional(),
  genders: selectionSchema("Cinsiyet"),
  placements: selectionSchema("Tasarım yeri"),
  views: selectionSchema("Görünüm"),
  viewNote: z.string().max(40).optional(),
  printAreas: z.array(printAreaSchema).max(MAX_PRINT_AREAS).optional(),
});

export async function updateMockupAction(id: string, patch: z.input<typeof mockupPatchSchema>): Promise<MediaResult> {
  await requireSession();
  const parsedId = mediaIdSchema.safeParse(id);
  const parsed = mockupPatchSchema.safeParse(patch);
  if (!parsedId.success || !parsed.success) return { ok: false, error: parsed.success ? "Geçersiz istek." : issue(parsed.error) };
  try {
    return { ok: true, data: await updateMockup(parsedId.data, parsed.data) };
  } catch (err) {
    return fail(err, "Mockup kaydedilemedi.");
  }
}

/** "Kutuları diğer mockup'lara uygula": kaynak mockup'ın baskı kutuları, aynı profilin seçilen hedef mockup'larına KOPYALANIR (hedeflerin kutuları değişir). */
export async function applyBoxesToMockupsAction(
  sourceId: string,
  areas: z.input<typeof printAreaSchema>[],
  targetIds: string[],
): Promise<MediaResult<{ state: ProfileMediaState; updated: number }>> {
  await requireSession();
  const parsed = z
    .object({ sourceId: mediaIdSchema, areas: z.array(printAreaSchema).max(MAX_PRINT_AREAS), targetIds: z.array(mediaIdSchema).min(1).max(60) })
    .safeParse({ sourceId, areas, targetIds });
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    return { ok: true, data: await applyBoxesToMockups(parsed.data.sourceId, parsed.data.areas as PrintArea[], parsed.data.targetIds) };
  } catch (err) {
    return fail(err, "Kutular uygulanamadı.");
  }
}

export async function setFixedPhotosPositionAction(profileId: string, position: "after" | "before"): Promise<MediaResult> {
  await requireSession();
  const parsed = z.object({ profileId: mediaIdSchema, position: z.enum(FIXED_PHOTO_POSITIONS) }).safeParse({ profileId, position });
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    return { ok: true, data: await setFixedPhotosPosition(parsed.data.profileId, parsed.data.position) };
  } catch (err) {
    return fail(err, "Ayar kaydedilemedi.");
  }
}

export type ImportOutcome = { state: ProfileMediaState; result: ImportResult };

/** Drive Picker ile secilen gorselleri bos mockup olarak kaydeder (renk + gorunum kullanicidan). */
export async function importBlankMockupsAction(input: {
  profileId: string;
  moveIntoFolder: boolean;
  files: { driveFileId: string; colorValue: string; genders?: string[]; placements?: string[]; views?: string[]; viewNote?: string }[];
}): Promise<MediaResult<ImportOutcome>> {
  await requireSession();
  const parsed = z
    .object({
      profileId: mediaIdSchema,
      moveIntoFolder: z.boolean(),
      files: z.array(z.object({ driveFileId: driveIdSchema, colorValue: z.string().min(1).max(100), genders: selectionSchema("Cinsiyet"), placements: selectionSchema("Tasarım yeri"), views: selectionSchema("Görünüm"), viewNote: z.string().max(40).optional() })).min(1).max(60),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    const result = await importBlankMockups(parsed.data);
    return { ok: true, data: { result, state: (await getProfileMediaState(parsed.data.profileId))! } };
  } catch (err) {
    return fail(err, "Mockuplar eklenemedi.");
  }
}

/** Drive Picker ile secilen foto/videoyu sabit medya olarak kaydeder. */
export async function importProfileMediaAction(input: { profileId: string; moveIntoFolder: boolean; driveFileIds: string[] }): Promise<MediaResult<ImportOutcome>> {
  await requireSession();
  const parsed = z
    .object({ profileId: mediaIdSchema, moveIntoFolder: z.boolean(), driveFileIds: z.array(driveIdSchema).min(1).max(20) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    const result = await importProfileMedia(parsed.data);
    return { ok: true, data: { result, state: (await getProfileMediaState(parsed.data.profileId))! } };
  } catch (err) {
    return fail(err, "Dosyalar eklenemedi.");
  }
}
