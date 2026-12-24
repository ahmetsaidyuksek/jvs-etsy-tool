"use server";

import { z } from "zod";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { importProfileMedia, type ImportResult } from "@/lib/profile-media/import";
import { requestOrigin, verifiedOrigin } from "@/lib/uploads/origin";
import {
  UploadError,
  completeMedia,
  failMedia,
  getProfileMediaState,
  moveMedia,
  prepareMedia,
  retryMedia,
  setFixedPhotosPosition,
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

export type MediaResult<T = ProfileMediaState> = { ok: true; data: T } | { ok: false; error: string };

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof UploadError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: fallback };
}

const kindSchema = z.enum(MEDIA_KINDS);
const issue = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid value.";

/** Tek dosya icin satir + Drive yukleme oturumu. Baytlar tarayicidan dogrudan Google'a gider. */
export async function prepareMediaUploadAction(
  input: PrepareMediaInput,
): Promise<MediaResult<{ id: string; kind: MediaKind; fileName: string; uploadUrl: string }>> {
  await requireOwnerWorkspaceSession();
  const parsed = prepareMediaSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    return { ok: true, data: await prepareMedia(input, o.origin) };
  } catch (err) {
    return fail(err, "Could not prepare the upload.");
  }
}

export async function completeMediaUploadAction(input: { kind: MediaKind; id: string; driveFileId: string }): Promise<MediaResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ kind: kindSchema, id: mediaIdSchema, driveFileId: driveIdSchema }).safeParse(input);
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    return { ok: true, data: await completeMedia(parsed.data.kind, parsed.data.id, parsed.data.driveFileId) };
  } catch (err) {
    return fail(err, "Could not verify the file.");
  }
}

export async function failMediaUploadAction(kind: MediaKind, id: string): Promise<{ ok: boolean }> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ kind: kindSchema, id: mediaIdSchema }).safeParse({ kind, id });
  if (!parsed.success) return { ok: false };
  await failMedia(parsed.data.kind, parsed.data.id).catch(() => undefined);
  return { ok: true };
}

export async function retryMediaUploadAction(kind: MediaKind, id: string): Promise<MediaResult<{ uploadUrl: string }>> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ kind: kindSchema, id: mediaIdSchema }).safeParse({ kind, id });
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  const origin = await requestOrigin();
  if (!origin) return { ok: false, error: "Could not determine the request origin." };
  try {
    return { ok: true, data: await retryMedia(parsed.data.kind, parsed.data.id, origin) };
  } catch (err) {
    return fail(err, "Could not start the retry.");
  }
}

export async function moveMediaAction(kind: "photo", id: string, dir: "up" | "down"): Promise<MediaResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ kind: z.literal("photo"), id: mediaIdSchema, dir: z.enum(["up", "down"]) }).safeParse({ kind, id, dir });
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    return { ok: true, data: await moveMedia(parsed.data.kind, parsed.data.id, parsed.data.dir) };
  } catch (err) {
    return fail(err, "Could not change the order.");
  }
}

export async function setFixedPhotosPositionAction(profileId: string, position: "after" | "before"): Promise<MediaResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.object({ profileId: mediaIdSchema, position: z.enum(FIXED_PHOTO_POSITIONS) }).safeParse({ profileId, position });
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    return { ok: true, data: await setFixedPhotosPosition(parsed.data.profileId, parsed.data.position) };
  } catch (err) {
    return fail(err, "Could not save the setting.");
  }
}

export type ImportOutcome = { state: ProfileMediaState; result: ImportResult };

/** Drive Picker ile secilen foto/videoyu sabit medya olarak kaydeder. */
export async function importProfileMediaAction(input: { profileId: string; moveIntoFolder: boolean; driveFileIds: string[] }): Promise<MediaResult<ImportOutcome>> {
  await requireOwnerWorkspaceSession();
  const parsed = z
    .object({ profileId: mediaIdSchema, moveIntoFolder: z.boolean(), driveFileIds: z.array(driveIdSchema).min(1).max(20) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  try {
    const result = await importProfileMedia(parsed.data);
    return { ok: true, data: { result, state: (await getProfileMediaState(parsed.data.profileId))! } };
  } catch (err) {
    return fail(err, "Could not add files.");
  }
}
