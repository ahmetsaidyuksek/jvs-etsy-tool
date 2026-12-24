"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { isConfirmed } from "@/lib/trash/confirm";
import { TRASH_KINDS } from "@/lib/trash/model";
import {
  TrashError,
  deleteToTrash,
  emptyTrash,
  previewDelete,
  purgeEntry,
  restoreEntry,
  type DeleteOutcome,
  type DeletePreview,
} from "@/lib/trash/service";

export type TrashResult<T = undefined> = { ok: true; data: T; warnings?: string[] } | { ok: false; error: string };

const idSchema = z.string().min(1).max(64);
const requestSchema = z.object({
  kind: z.enum(TRASH_KINDS),
  ids: z.array(idSchema).min(1).max(500),
});

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof TrashError) return { ok: false, error: err.message.slice(0, 400) };
  return { ok: false, error: fallback };
}

/** Silme ve geri yukleme birden cok sayfayi etkiler. */
function revalidateAll() {
  for (const p of ["/sections", "/listings", "/profiles", "/mockup", "/new-product", "/trash"]) revalidatePath(p, "layout");
}

/** Silme onizlemesi: ne silinecek, hangi ilanlar etkilenecek, onay gerekir mi. Hicbir sey degismez. */
export async function previewDeleteAction(input: z.input<typeof requestSchema>): Promise<TrashResult<DeletePreview>> {
  await requireOwnerWorkspaceSession();
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  try {
    return { ok: true, data: await previewDelete(parsed.data) };
  } catch (err) {
    return fail(err, "Could not prepare the preview.");
  }
}

const deleteSchema = z.object({
  request: requestSchema,
  deleteEtsyDrafts: z.boolean(),
  /** Buyuk silmelerde kullanicinin yazdigi onay metni */
  confirmText: z.string().max(200).optional(),
});

/**
 * Cop kutusuna tasiyarak siler. Sunucu tarafi onay kuralini ve guncel sayilari YENIDEN dogrular
 * (istemcinin gosterdigi onizlemeye guvenilmez).
 */
export async function deleteToTrashAction(input: z.input<typeof deleteSchema>): Promise<TrashResult<DeleteOutcome>> {
  await requireOwnerWorkspaceSession();
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { request, deleteEtsyDrafts, confirmText } = parsed.data;
  try {
    const preview = await previewDelete(request);
    if (!isConfirmed(preview.confirm, confirmText ?? "")) {
      return { ok: false, error: "The confirmation text did not match. Nothing was deleted." };
    }
    const outcome = await deleteToTrash(request, { deleteEtsyDrafts });
    revalidateAll();
    return { ok: true, data: outcome, warnings: outcome.warnings };
  } catch (err) {
    return fail(err, "Could not delete this item.");
  }
}

export async function restoreTrashAction(id: string): Promise<TrashResult<{ label: string }>> {
  await requireOwnerWorkspaceSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  try {
    const r = await restoreEntry(parsed.data);
    revalidateAll();
    return { ok: true, data: { label: r.label }, warnings: r.warnings };
  } catch (err) {
    return fail(err, "Could not restore this item.");
  }
}

export async function purgeTrashEntryAction(id: string): Promise<TrashResult> {
  await requireOwnerWorkspaceSession();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  try {
    const ok = await purgeEntry(parsed.data);
    revalidatePath("/trash");
    return ok ? { ok: true, data: undefined } : { ok: false, error: "Record not found." };
  } catch (err) {
    return fail(err, "Could not permanently delete this item.");
  }
}

export async function emptyTrashAction(): Promise<TrashResult<{ count: number }>> {
  await requireOwnerWorkspaceSession();
  try {
    const count = await emptyTrash();
    revalidatePath("/trash");
    return { ok: true, data: { count } };
  } catch (err) {
    return fail(err, "Could not empty the trash.");
  }
}
