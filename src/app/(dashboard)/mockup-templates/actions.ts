"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { logActivity } from "@/lib/activity/log";
import { importLibraryMockups } from "@/lib/mockup-library/import";
import {
  UploadError,
  applyBoxesToLibraryMockups,
  completeLibraryMockup,
  createColor,
  createColorsBulk,
  deleteColor,
  failLibraryMockup,
  importProfileColors,
  moveColor,
  setColorSort,
  prepareLibraryMockup,
  retryLibraryMockup,
  updateColor,
  updateLibraryMockup,
  linkMockupsToProfile,
} from "@/lib/mockup-library/service";
import { prisma } from "@/lib/db";
import { addMockupOption } from "@/lib/settings";
import { newBoxId } from "@/lib/mockups/geometry";
import { COLOR_SORTS, SHADES, libraryImportFileSchema, libraryMockupPatchSchema, prepareLibraryMockupSchema, type LibraryState, type PrepareLibraryMockupInput } from "@/lib/mockup-library/types";
import { MAX_PRINT_AREAS, type PrintArea } from "@/lib/mockups/geometry";
import { DEFAULT_MOCKUP_OPTIONS, suggestPlacements } from "@/lib/profile-media/options";
import { driveIdSchema, printAreaSchema } from "@/lib/profile-media/types";
import type { ImportResult } from "@/lib/profile-media/import";
import { requestOrigin, verifiedOrigin } from "@/lib/uploads/origin";

export type LibResult<T = LibraryState> = { ok: true; data: T } | { ok: false; error: string };

function fail(err: unknown, fallback: string): { ok: false; error: string } {
  if (err instanceof UploadError) return { ok: false, error: err.message.slice(0, 300) };
  return { ok: false, error: fallback };
}
const issue = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid value.";
const id64 = z.string().min(1).max(64);

function refresh() {
  revalidatePath("/mockup-templates");
  revalidatePath("/profiles", "layout");
  revalidatePath("/mockup");
  revalidatePath("/catalog", "layout");
  revalidatePath("/colors");
}

// --- Renkler ---------------------------------------------------------------------------------

const hexSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Invalid color code.");

export async function createColorAction(name: string, shade: "light" | "dark", hex?: string | null): Promise<LibResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ name: z.string().max(100), shade: z.enum(SHADES), hex: hexSchema.nullish() }).safeParse({ name, shade, hex });
  if (!p.success) return { ok: false, error: issue(p.error) };
  try {
    const data = await createColor(p.data.name, p.data.shade, p.data.hex);
    await logActivity({ action: "settings.mockup_color", entityType: "settings", label: `Added mockup template color ${p.data.name.trim()}` });
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not add the color.");
  }
}

export async function createColorsBulkAction(text: string): Promise<LibResult<{ state: LibraryState; added: string[]; existing: string[]; invalid: string[]; overLimit: string[] }>> {
  await requireOwnerWorkspaceSession();
  const p = z.string().max(20000).safeParse(text);
  if (!p.success) return { ok: false, error: issue(p.error) };
  try {
    const data = await createColorsBulk(p.data);
    if (data.added.length) await logActivity({ action: "settings.mockup_color", entityType: "settings", label: `Added colors in bulk (${data.added.length}) — ${data.added.slice(0, 20).join(", ")}${data.added.length > 20 ? "…" : ""}` });
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not add the colors.");
  }
}

export async function updateColorAction(id: string, patch: { name?: string; shade?: "light" | "dark"; hex?: string | null }): Promise<LibResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ id: id64, patch: z.object({ name: z.string().max(100).optional(), shade: z.enum(SHADES).optional(), hex: hexSchema.nullable().optional() }) }).safeParse({ id, patch });
  if (!p.success) return { ok: false, error: issue(p.error) };
  try {
    const data = await updateColor(p.data.id, p.data.patch);
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not update the color.");
  }
}

export async function deleteColorAction(id: string): Promise<LibResult> {
  await requireOwnerWorkspaceSession();
  const p = id64.safeParse(id);
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    const data = await deleteColor(p.data);
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not delete the color.");
  }
}

export async function moveColorAction(id: string, dir: "up" | "down"): Promise<LibResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ id: id64, dir: z.enum(["up", "down"]) }).safeParse({ id, dir });
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    const data = await moveColor(p.data.id, p.data.dir);
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not change the order.");
  }
}

export async function setColorSortAction(mode: string): Promise<LibResult> {
  await requireOwnerWorkspaceSession();
  const p = z.enum(COLOR_SORTS).safeParse(mode);
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    const data = await setColorSort(p.data);
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not change the sort order.");
  }
}

export async function importProfileColorsAction(profileId: string): Promise<LibResult<{ state: LibraryState; added: number; skipped: number }>> {
  await requireOwnerWorkspaceSession();
  const p = id64.safeParse(profileId);
  if (!p.success) return { ok: false, error: "Invalid request." };
  try {
    const data = await importProfileColors(p.data);
    if (data.added > 0) await logActivity({ action: "settings.mockup_color", entityType: "settings", label: `Added ${data.added} blank mockup color${data.added === 1 ? "" : "s"} from the profile` });
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not add the colors.");
  }
}

// --- Mockup yukleme (baytlar tarayicidan dogrudan Google'a gider) --------------------------------------

export async function prepareLibraryUploadAction(input: PrepareLibraryMockupInput): Promise<LibResult<{ id: string; fileName: string; uploadUrl: string }>> {
  await requireOwnerWorkspaceSession();
  const parsed = prepareLibraryMockupSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: issue(parsed.error) };
  const o = await verifiedOrigin(parsed.data.origin);
  if (!o.ok) return o;
  try {
    return { ok: true, data: await prepareLibraryMockup(input, o.origin) };
  } catch (err) {
    return fail(err, "Could not prepare the upload.");
  }
}

export async function completeLibraryUploadAction(input: { id: string; driveFileId: string }): Promise<LibResult> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ id: id64, driveFileId: driveIdSchema }).safeParse(input);
  if (!p.success) return { ok: false, error: issue(p.error) };
  try {
    const data = await completeLibraryMockup(p.data.id, p.data.driveFileId);
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not verify the file.");
  }
}

export async function failLibraryUploadAction(id: string): Promise<{ ok: boolean }> {
  await requireOwnerWorkspaceSession();
  const p = id64.safeParse(id);
  if (!p.success) return { ok: false };
  await failLibraryMockup(p.data).catch(() => undefined);
  return { ok: true };
}

export async function retryLibraryUploadAction(id: string): Promise<LibResult<{ uploadUrl: string }>> {
  await requireOwnerWorkspaceSession();
  const p = id64.safeParse(id);
  if (!p.success) return { ok: false, error: "Invalid request." };
  const origin = await requestOrigin();
  if (!origin) return { ok: false, error: "Could not determine the request origin." };
  try {
    return { ok: true, data: await retryLibraryMockup(p.data, origin) };
  } catch (err) {
    return fail(err, "Could not start the retry.");
  }
}

// --- Kategori / tema listesine ekleme (formdan) -------------------------------------------------

export async function addMockupOptionAction(kind: "categories" | "themes", value: string): Promise<LibResult<string[]>> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ kind: z.enum(["categories", "themes"]), value: z.string().trim().min(1).max(40) }).safeParse({ kind, value });
  if (!p.success) return { ok: false, error: issue(p.error) };
  try {
    const list = await addMockupOption(p.data.kind, p.data.value);
    refresh();
    return { ok: true, data: list };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message.slice(0, 300) : "Could not add the option." };
  }
}

// --- Renk chart'i -> bos mockup (her rengin ustune baski kutusu) ---------------------------------

const chartBoxSchema = z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1), w: z.number().min(0).max(1), h: z.number().min(0).max(1) });

/**
 * Profilin renk chart'ini kutuphaneye bos mockup olarak yukler (hazirla). Mockup rengi chart'taki ilk renktir
 * (ortak renk listesinden); tasarim, mockup olusturulurken her rengin baski kutusuna yerlesir.
 */
export async function prepareChartMockupAction(input: { origin: string; name: string; size: number; width: number; height: number; colorNames: string[] }): Promise<LibResult<{ id: string; fileName: string; uploadUrl: string }>> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ origin: z.string().min(1).max(300), name: z.string().min(1).max(255), size: z.number().int().min(1), width: z.number().int().min(1), height: z.number().int().min(1), colorNames: z.array(z.string().max(40)).min(1).max(MAX_PRINT_AREAS) }).safeParse(input);
  if (!p.success) return { ok: false, error: issue(p.error) };
  const o = await verifiedOrigin(p.data.origin);
  if (!o.ok) return o;
  const names = p.data.colorNames.map((n) => n.trim().toLowerCase());
  const colors = await prisma.mockupColor.findMany({ select: { id: true, name: true } });
  const color = names.map((n) => colors.find((c) => c.name.trim().toLowerCase() === n)).find(Boolean);
  if (!color) return { ok: false, error: "None of the chart colors are in the shared color list." };
  try {
    const data = await prepareLibraryMockup({ origin: o.origin, name: p.data.name, mimeType: "image/png", size: p.data.size, width: p.data.width, height: p.data.height, colorId: color.id, garmentType: "Color Chart", views: ["Color Chart"], placements: suggestPlacements(["front"], DEFAULT_MOCKUP_OPTIONS.placements) }, o.origin);
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not prepare the upload.");
  }
}

/** Yuklemeyi tamamlar, her renge "front" baski kutusu yazar ve mockup'i profile baglar. */
export async function completeChartMockupAction(input: { id: string; driveFileId: string; profileId: string; boxes: z.input<typeof chartBoxSchema>[] }): Promise<LibResult<{ linked: number }>> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ id: id64, driveFileId: driveIdSchema, profileId: id64, boxes: z.array(chartBoxSchema).min(1).max(MAX_PRINT_AREAS) }).safeParse(input);
  if (!p.success) return { ok: false, error: issue(p.error) };
  try {
    await completeLibraryMockup(p.data.id, p.data.driveFileId);
    const areas: PrintArea[] = p.data.boxes.map((b) => ({ id: newBoxId(), role: "front", x: b.x, y: b.y, w: b.w, h: b.h, alignH: "center", alignV: "middle" }));
    await updateLibraryMockup(p.data.id, { printAreas: areas });
    const linked = await linkMockupsToProfile(p.data.profileId, [p.data.id]);
    await logActivity({ action: "upload.chart_mockup", entityType: "profile", entityId: p.data.profileId, label: `Added color chart as a blank mockup (${areas.length} box${areas.length === 1 ? "" : "es"})` }).catch(() => undefined);
    refresh();
    return { ok: true, data: { linked } };
  } catch (err) {
    return fail(err, "Could not save the chart mockup.");
  }
}

// --- Duzenleme ---------------------------------------------------------------------------------

const patchSchema = libraryMockupPatchSchema.extend({ printAreas: z.array(printAreaSchema).max(MAX_PRINT_AREAS).optional() });

export async function updateLibraryMockupAction(id: string, patch: z.input<typeof patchSchema>): Promise<LibResult> {
  await requireOwnerWorkspaceSession();
  const pid = id64.safeParse(id);
  const p = patchSchema.safeParse(patch);
  if (!pid.success || !p.success) return { ok: false, error: p.success ? "Invalid request." : issue(p.error) };
  try {
    const data = await updateLibraryMockup(pid.data, p.data as Parameters<typeof updateLibraryMockup>[1]);
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not save the mockup.");
  }
}

/** "Apply boxes to other mockups": kaynak mockup'ın baskı kutuları kütüphanede seçilen hedeflere KOPYALANIR (hedeflerin kutuları değişir). */
export async function applyBoxesToLibraryAction(
  sourceId: string,
  areas: z.input<typeof printAreaSchema>[],
  targetIds: string[],
): Promise<LibResult<{ state: LibraryState; updated: number }>> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ sourceId: id64, areas: z.array(printAreaSchema).max(MAX_PRINT_AREAS), targetIds: z.array(id64).min(1).max(500) }).safeParse({ sourceId, areas, targetIds });
  if (!p.success) return { ok: false, error: issue(p.error) };
  try {
    const data = await applyBoxesToLibraryMockups(p.data.sourceId, p.data.areas as PrintArea[], p.data.targetIds);
    refresh();
    return { ok: true, data };
  } catch (err) {
    return fail(err, "Could not apply the boxes.");
  }
}

export type LibraryImportOutcome = { state: LibraryState; result: ImportResult };

/** Drive Picker ile secilen gorselleri kutuphaneye ekler (Blank Mockups klasorune tasinir/adlandirilir). */
export async function importLibraryMockupsAction(input: { moveIntoFolder: boolean; files: z.input<typeof libraryImportFileSchema>[] }): Promise<LibResult<LibraryImportOutcome>> {
  await requireOwnerWorkspaceSession();
  const p = z.object({ moveIntoFolder: z.boolean(), files: z.array(libraryImportFileSchema).min(1).max(100) }).safeParse(input);
  if (!p.success) return { ok: false, error: issue(p.error) };
  try {
    const result = await importLibraryMockups(p.data);
    const { getLibraryState } = await import("@/lib/mockup-library/service");
    refresh();
    return { ok: true, data: { result, state: await getLibraryState() } };
  } catch (err) {
    return fail(err, "Could not add the mockups.");
  }
}

/** Silme sonrasi (Silinenler'e tasindi) guncel kutuphane durumu. */
export async function refreshLibraryAction(): Promise<LibResult> {
  await requireOwnerWorkspaceSession();
  const { getLibraryState } = await import("@/lib/mockup-library/service");
  refresh();
  return { ok: true, data: await getLibraryState() };
}
