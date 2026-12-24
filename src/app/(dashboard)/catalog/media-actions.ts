"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import {
  UploadError,
  completeModelMedia,
  deleteModelMedia,
  failModelMedia,
  moveModelMedia,
  prepareModelMedia,
  renameModelMedia,
  setModelMediaInclude,
} from "@/lib/brand-catalog/media";
import { CHART_KINDS, MAX_MEDIA_TITLE, MAX_MODEL_MEDIA_BYTES, MODEL_MEDIA_MIME, type ModelMediaDTO } from "@/lib/brand-catalog/media-core";
import { verifiedOrigin } from "@/lib/uploads/origin";

export type MediaResult<T = ModelMediaDTO[]> = { ok: true; data: T } | { ok: false; error: string };

const id64 = z.string().min(1).max(64);
const fail = (err: unknown, fallback: string): { ok: false; error: string } => (err instanceof UploadError ? { ok: false, error: err.message.slice(0, 300) } : { ok: false, error: fallback });
const refresh = () => revalidatePath("/catalog");

const prepareSchema = z.object({
  origin: z.string().max(200),
  modelId: id64,
  title: z.string().min(1).max(MAX_MEDIA_TITLE + 20),
  mimeType: z.enum(MODEL_MEDIA_MIME),
  size: z.number().int().positive().max(MAX_MODEL_MEDIA_BYTES),
  width: z.number().int().positive().max(20000).nullish(),
  height: z.number().int().positive().max(20000).nullish(),
  source: z.enum(["upload", "chart"]),
  chartKind: z.enum(CHART_KINDS).nullish(),
});

/** Model sabit gorseli: satir + Drive resumable oturumu (dosya tarayicidan dogrudan Drive'a gider). */
export async function prepareModelMediaAction(input: z.input<typeof prepareSchema>): Promise<MediaResult<{ id: string; fileName: string; uploadUrl: string }>> {
  await requireOwnerWorkspaceSession();
  const p = prepareSchema.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Invalid file." };
  const o = await verifiedOrigin(p.data.origin);
  if (!o.ok) return o;
  try {
    return { ok: true, data: await prepareModelMedia(p.data, o.origin) };
  } catch (err) {
    return fail(err, "Could not prepare the upload.");
  }
}

export async function completeModelMediaAction(id: string, driveFileId: string): Promise<MediaResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ id: id64, driveFileId: z.string().regex(/^[A-Za-z0-9_-]{5,200}$/) }).safeParse({ id, driveFileId });
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    const data = await completeModelMedia(p.data.id, p.data.driveFileId);
    const row = data.find((m) => m.id === p.data.id);
    await logActivity({ action: "edit.catalog", entityType: "settings", label: `Added static model image ${row?.title ?? ""}`, details: { file: row?.fileName ?? "" } });
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not verify the file.");
  }
}

export async function failModelMediaAction(id: string): Promise<void> {
  await requireOwnerWorkspaceSession();
  if (id64.safeParse(id).success) await failModelMedia(id);
}

async function run(fn: () => Promise<ModelMediaDTO[]>, fallback: string): Promise<MediaResult> {
  await requireOwnerWorkspaceSession();
  try {
    const data = await fn();
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, fallback);
  }
}

export async function renameModelMediaAction(id: string, title: string): Promise<MediaResult> {
  const p = z.object({ id: id64, title: z.string().min(1).max(MAX_MEDIA_TITLE + 20) }).safeParse({ id, title });
  if (!p.success) return { ok: false, error: "Invalid name." };
  return run(() => renameModelMedia(p.data.id, p.data.title), "Could not rename this item.");
}
export async function setModelMediaIncludeAction(id: string, include: boolean): Promise<MediaResult> {
  if (!id64.safeParse(id).success) return { ok: false, error: "Invalid request." };
  return run(() => setModelMediaInclude(id, include), "Could not save changes.");
}
export async function moveModelMediaAction(id: string, dir: "up" | "down"): Promise<MediaResult> {
  if (!id64.safeParse(id).success || (dir !== "up" && dir !== "down")) return { ok: false, error: "Invalid request." };
  return run(() => moveModelMedia(id, dir), "Could not move this item.");
}
export async function deleteModelMediaAction(id: string): Promise<MediaResult> {
  if (!id64.safeParse(id).success) return { ok: false, error: "Invalid request." };
  return run(() => deleteModelMedia(id), "Could not delete this item.");
}
