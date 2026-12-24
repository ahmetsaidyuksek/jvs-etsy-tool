"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { sharedPrisma } from "@/lib/db";
import { requireSession, requireOwnerWorkspaceSession } from "@/lib/auth";
import { loadTaxonomyProperties } from "@/lib/etsy/load-options";
import { copyProfile, type CopyProfileResult } from "@/lib/profile-media/copy-profile";
import { applyProfilePropagation, type ApplyResult } from "@/lib/profiles/propagate-service";
import type { TaxonomyPropertyOption } from "@/lib/etsy/options";
import { legacyImportConflict, parseProfileRow, preserveAbsentColumns, profileRowSummary } from "@/lib/profiles/columns";
import { MAX_PROFILE_IMPORT_ROWS, parseProfilesBuffer } from "@/lib/profiles/parse-file";
import { profileInputSchema, type ProfileInput } from "@/lib/profiles/types";
import {
  ProfileError,
  createProfile,
  existingProfileNames,
  listProfiles,
  updateProfile,
  upsertProfilesByName,
} from "@/lib/repositories/profiles";

export type SimpleResult = { ok: true } | { ok: false; error: string };
export type IdResult = { ok: true; id: string } | { ok: false; error: string };
export type UpdateProfileResult = { ok: true; id: string; propagated?: ApplyResult } | { ok: false; error: string };

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

function messageOf(err: unknown, fallback: string): string {
  if (err instanceof ProfileError) return err.message;
  return err instanceof Error && err.message ? err.message.slice(0, 300) : fallback;
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid values";
}

function revalidateAll(id: string) {
  revalidatePath("/profiles");
  revalidatePath(`/profiles/${id}`);
  revalidatePath("/listings");
}

function validId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id.length <= 64;
}

export async function createProfileAction(input: ProfileInput): Promise<IdResult> {
  await requireOwnerWorkspaceSession();
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const created = await createProfile(input);
    await logActivity({ action: "edit.profile_create", entityType: "profile", entityId: created.id, label: `Created profile ${parsed.data.name}` });
    revalidatePath("/profiles");
    return { ok: true, id: created.id };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not save the profile.") };
  }
}

/**
 * Profili kaydeder. `propagate` true ise bagli ilanlara fiyat/varyasyon ve sabit gorsel/video degisiklikleri
 * (kilitsiz gruplar) uygulanir; plan kayit sonrasi yeniden hesaplanir.
 */
export async function updateProfileAction(
  id: string,
  input: ProfileInput,
  opts: { propagate?: boolean } = {},
): Promise<UpdateProfileResult> {
  await requireOwnerWorkspaceSession();
  if (opts.propagate) await requireSession();
  if (!validId(id)) return { ok: false, error: "Invalid request." };
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  try {
    const updated = await updateProfile(id, input);
    if (!updated) return { ok: false, error: "Profile not found." };
    let propagated: ApplyResult | undefined;
    if (opts.propagate === true) {
      try {
        propagated = (await applyProfilePropagation(id)) ?? undefined;
      } catch (err) {
        revalidateAll(id);
        return { ok: false, error: `Profile saved. Could not update listings (${messageOf(err, "unknown error")}).` };
      }
    }
    await logActivity({
      action: "edit.profile_save",
      entityType: "profile",
      entityId: id,
      label: propagated ? `Saved profile ${parsed.data.name} and updated ${propagated.updated} listing${propagated.updated === 1 ? "" : "s"}` : `Saved profile ${parsed.data.name}`,
      details: propagated
        ? { listings: propagated.updated, skipped: propagated.lockedSkipped, failed: propagated.blocked, updated: propagated.markedDirty }
        : { propagated: false },
    });
    revalidateAll(id);
    return { ok: true, id, propagated };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not save the profile.") };
  }
}

export type CopyProfileActionResult = ({ ok: true } & CopyProfileResult) | { ok: false; error: string };

/**
 * Profili "<ad> (kopya)" olarak kopyalar (ilanlar kopyalanmaz). `withMedia` açıksa boş mockup'lar (baskı kutularıyla)
 * ve sabit medya satırları kopyalanır; Drive dosyaları yeni profilin klasörüne Drive'da kopyalanır.
 */
export async function copyProfileAction(id: string, withMedia: boolean): Promise<CopyProfileActionResult> {
  await requireOwnerWorkspaceSession();
  if (!validId(id) || typeof withMedia !== "boolean") return { ok: false, error: "Invalid request." };
  try {
    const res = await copyProfile(id, { withMedia });
    if (!res) return { ok: false, error: "Profile not found." };
    await logActivity({
      action: "copy.profile",
      entityType: "profile",
      entityId: res.id,
      label: `Copied profile ${res.name}`,
      details: { from: id, withMedia, files: res.copiedPhotos + res.copiedVideos + res.copiedMockups },
    });
    revalidatePath("/profiles");
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not copy the profile.") };
  }
}

// --- Ice aktarma ---------------------------------------------------------------

export type ImportPreviewRow = {
  /** Dosyadaki satir numarasi (baslik = 1) */
  line: number;
  name: string;
  errors: string[];
  exists: boolean;
  summary: string;
};

export type ImportPreview =
  | {
      ok: true;
      rows: ImportPreviewRow[];
      /** Gecerli satirlarin dogrulanmis girdileri; commit icin geri gonderilir */
      inputs: ProfileInput[];
      warnings: string[];
      created: number;
      updated: number;
    }
  | { ok: false; error: string };

/** .xlsx / .csv dosyasini okur ve dogrular; hicbir sey kaydetmez. */
export async function previewProfileImportAction(formData: FormData): Promise<ImportPreview> {
  await requireOwnerWorkspaceSession();
  try {
    const file = formData.get("file");
    if (!(file instanceof File)) return { ok: false, error: "No file selected." };
    if (file.size === 0) return { ok: false, error: "The file is empty." };
    if (file.size > MAX_IMPORT_BYTES) return { ok: false, error: "The file must be 5 MB or smaller." };

    const parsed = await parseProfilesBuffer(file.name, Buffer.from(await file.arrayBuffer()));
    if (!parsed.ok) return parsed;

    const results = parsed.rows.map((row) => ({ row, res: parseProfileRow(row) }));
    const existing = await existingProfileNames(results.map((r) => r.row.name.trim()).filter(Boolean));

    // Eski dosyalarda olmayan sutunlar icin mevcut profilin degerleri korunur
    const needsExisting = results.some(({ row }) => existing.has(row.name.trim()));
    const byName = new Map((needsExisting ? await listProfiles(sharedPrisma) : []).map((p) => [p.name, p]));

    const seen = new Set<string>();
    const rows: ImportPreviewRow[] = [];
    const inputs: ProfileInput[] = [];
    let created = 0;
    let updated = 0;
    results.forEach(({ row, res }, i) => {
      const name = row.name.trim();
      const errors = res.ok ? [] : [...res.errors];
      const conflict = legacyImportConflict(row, byName.get(name));
      if (conflict) errors.push(conflict);
      if (name) {
        if (seen.has(name.toLowerCase())) errors.push("Another row in this file has the same name");
        seen.add(name.toLowerCase());
      }
      const exists = existing.has(name);
      if (errors.length === 0 && res.ok) {
        inputs.push(preserveAbsentColumns(res.input, byName.get(name), row.absent));
        if (exists) updated++;
        else created++;
      }
      rows.push({
        line: i + 2,
        name,
        errors,
        exists,
        summary: profileRowSummary(row),
      });
    });
    return { ok: true, rows, inputs, warnings: parsed.warnings, created, updated };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Could not read the file.") };
  }
}

export async function importProfilesAction(
  inputs: ProfileInput[],
): Promise<{ ok: true; created: number; updated: number } | { ok: false; error: string }> {
  await requireOwnerWorkspaceSession();
  const parsed = z
    .array(profileInputSchema)
    .min(1, "No profiles to import")
    .max(MAX_PROFILE_IMPORT_ROWS)
    .safeParse(inputs);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  const names = parsed.data.map((p) => p.name.toLowerCase());
  if (new Set(names).size !== names.length) return { ok: false, error: "Multiple profiles have the same name." };
  try {
    const res = await upsertProfilesByName(inputs);
    await logActivity({
      action: "bulk.profile_import",
      entityType: "profile",
      label: `Imported profiles (${res.created} new, ${res.updated} updated)`,
      details: { count: inputs.length, created: res.created, updated: res.updated },
    });
    revalidatePath("/profiles");
    return { ok: true, ...res };
  } catch (err) {
    return { ok: false, error: messageOf(err, "Import failed.") };
  }
}

// --- Kategori ozellikleri (Etsy'den yalnizca okunur) ---------------------------------

export type TaxonomyPropertiesActionResult =
  | { ok: true; properties: TaxonomyPropertyOption[] }
  | { ok: false; error: string };

export async function loadTaxonomyPropertiesAction(taxonomyId: number): Promise<TaxonomyPropertiesActionResult> {
  await requireOwnerWorkspaceSession();
  const parsed = z.number().int().positive().safeParse(taxonomyId);
  if (!parsed.success) return { ok: false, error: "Invalid category." };
  return loadTaxonomyProperties(parsed.data);
}
