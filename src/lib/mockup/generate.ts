import "server-only";
import { needsVariationChoice } from "@/lib/profiles/shop-variations";
import { getBusinessScope } from "@/lib/business-scope";

import { listingModelPhotos } from "@/lib/brand-catalog/media";
import { parseVariationModel } from "@/lib/variations/model";
import { parseIdList, profileModelIds } from "@/lib/brand-catalog/multi-profile";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import {
  DriveError,
  ROOT_FOLDER_NAME,
  createResumableUpload,
  ensureFolderPath,
  getConnectionInfo,
  getUploadedFile,
  trashFile,
} from "@/lib/drive";
import { PRINT_ROLES, type PrintRole } from "@/lib/mockups/geometry";
import {
  composeListingImages,
  generatedFileName,
  listingBudget,
  planRenders,
  renderKey,
  type InkTone,
  type PlanDesign,
} from "@/lib/mockups/plan";
import {
  completeFileSchema,
  finalizeRunSchema,
  prepareRunSchema,
  renderPlanSchema,
  type FinalizeRunResult,
  type PrepareRunInput,
  type PrepareRunResult,
  type RenderPlanDTO,
  type RenderPlanInput,
} from "@/lib/mockups/types";
import { orderedRunItems, RUN_CHECKPOINT_TTL_MS, unfinishedRunRows } from "@/lib/mockups/run-resume";
import { profileFolderName } from "@/lib/profile-media/service";
import { rowToLegacyView } from "@/lib/variations/legacy";
import { replaceListingDriveMedia } from "@/lib/repositories/listings";
import { ensureSkuFolder } from "@/lib/sections/service";
import { getLinkedMockupsForGeneration } from "@/lib/mockup-library/service";
import { garmentSkipNote, splitByGarmentType } from "@/lib/mockup-library/garment-match";
import { getMockupBadges, getMockupOptions } from "@/lib/settings";
import { UploadError, errorMessage as message, mapLimit } from "@/lib/uploads/core";
import { createDrafts, DraftError } from "./create-drafts";

export { UploadError };

/** Retry checkpoint is obsolete: the next explicit retry must start a fresh run. */
export class MockupResumeConflict extends UploadError {}

const JPEG = "image/jpeg";

function asTone(v: string): InkTone {
  return v === "light" || v === "dark" ? v : "any";
}

async function assertConnected(): Promise<void> {
  if (!(await getConnectionInfo())) throw new UploadError("Connect Google Drive in Settings.");
}

// --- Plan -----------------------------------------------------------------------------------

/** Tarayicida cizim icin gereken kayitlar. Yalnizca yuklenmis (Drive'da) dosyalar; SKU hazir degilse hata. */
export async function getRenderPlan(raw: RenderPlanInput): Promise<RenderPlanDTO> {
  const parsed = renderPlanSchema.safeParse(raw);
  if (!parsed.success) throw new UploadError("Invalid request.");
  const { skuId, profileId } = parsed.data;

  const [sku, profile] = await Promise.all([
    prisma.sku.findUnique({
      where: { id: skuId },
      include: {
        section: { select: { name: true } },
        designs: { orderBy: { number: "asc" }, include: { files: true } },
      },
    }),
    prisma.listingProfile.findUnique({
      where: { id: profileId },
      include: {
        media: { orderBy: [{ rank: "asc" }, { createdAt: "asc" }] },
      },
    }),
  ]);
  if (!sku) throw new UploadError("SKU not found.");
  if (!profile) throw new UploadError("Profile not found.");
  if (needsVariationChoice(profile)) throw new UploadError("Choose variations in the shop profile before rendering.");
  if (sku.status !== "ready") throw new UploadError(`${sku.code} is missing uploaded files.`);

  const designs: PlanDesign[] = sku.designs.map((d) => ({
    id: d.id,
    number: d.number,
    inkTone: asTone(d.inkTone),
    person: d.person,
    files: d.files.flatMap((f) =>
      f.status === "uploaded" && f.driveFileId && (PRINT_ROLES as readonly string[]).includes(f.role)
        ? [{ role: f.role as PrintRole, driveFileId: f.driveFileId }]
        : [],
    ),
  }));

  // Profile bagli kutuphane mockup'lari (etkin renk = baglanti degeri ya da mockup rengi adi); baski kutulari mockup'a aittir.
  const linked = await getLinkedMockupsForGeneration(profileId);
  const legacy = rowToLegacyView(profile);
  // Tisort turu <-> beden: turu hicbir bedenle baslamayan mockup bu profilde atlanir (turu bos olanlar her yerde kullanilir).
  // Cok modelli profilde (Style x Size x Color) tur, Style degerinden de anlasilir ("Sweatshirt" mockup'i -> Sweatshirt Style).
  const styleValues = (parseVariationModel(profile.variationsJson)?.variations ?? []).filter((v) => !v.isColor && /^(style|model|type)$/i.test(v.name.trim())).flatMap((v) => v.values.map((x) => x.value));
  // Katalog modeline bagli mockup: profilin modelleriyle kesisiyorsa kullanilir (tur kurali atlanir); profilde model yoksa tur kurali.
  const pModels = profileModelIds(profile);
  const byModel = linked.filter((m) => m.modelIds.length > 0 && pModels.length > 0);
  const rest = linked.filter((m) => !(m.modelIds.length > 0 && pModels.length > 0));
  const garment = splitByGarmentType(rest, [...legacy.sizes.map((s) => s.value), ...styleValues], (await getMockupOptions()).garmentTypes);
  const okIds = new Set([...garment.allowed, ...byModel.filter((m) => m.modelIds.some((id) => pModels.includes(id)))].map((m) => m.id));
  // Baglanti sirasi korunur
  const mockups = linked.filter((m) => okIds.has(m.id));
  const garmentNotes = garment.excludedTypes.map(garmentSkipNote);

  const uploaded = profile.media.filter((m) => m.status === "uploaded" && m.driveFileId);
  const [previousCount, listing] = await Promise.all([
    prisma.generatedMockup.count({ where: { skuId, profileId, status: "uploaded" } }),
    prisma.listing.findFirst({ where: { skuId, profileId }, select: { id: true, _count: { select: { images: true } } } }),
  ]);

  const video = uploaded.find((m) => m.kind === "video");
  return {
    sku: { id: sku.id, code: sku.code, sectionName: sku.section.name },
    profile: {
      id: profile.id,
      name: profile.name,
      fixedPhotosPosition: profile.fixedPhotosPosition === "before" ? "before" : "after",
      colors: legacy.colors,
    },
    designs,
    mockups,
    garmentNotes,
    badges: await getMockupBadges(),
    fixedPhotos: [
      ...uploaded.filter((m) => m.kind === "photo").map((m) => ({ id: m.id, fileName: m.fileName })),
      ...(await listingModelPhotos(profileModelIds(profile), parseIdList(profile.modelMediaOff))),
    ],
    video: video ? { id: video.id, fileName: video.fileName } : null,
    previousCount,
    listing: listing ? { id: listing.id, imageCount: listing._count.images } : null,
  };
}

// --- Drive klasoru ---------------------------------------------------------------------------

/** `JVS - Listing Tool/<Bölüm>/<SKU>/<Profil adı>` klasoru (yoksa olusturulur). */
async function ensureRunFolder(skuId: string, profileId: string): Promise<{ id: string; path: string }> {
  const [sku, profile] = await Promise.all([
    prisma.sku.findUnique({ where: { id: skuId }, select: { code: true, section: { select: { name: true } } } }),
    prisma.listingProfile.findUnique({ where: { id: profileId }, select: { name: true } }),
  ]);
  if (!sku || !profile) throw new UploadError("SKU or profile not found.");
  try {
    const skuFolder = await ensureSkuFolder(skuId);
    const folderName = profileFolderName(profile.name);
    const { shop } = await getBusinessScope();
    if (!shop) throw new Error("Select a shop to generate mockups.");
    const shopFolder = await ensureFolderPath(skuFolder.driveFolderId, "Shop " + shop.etsyShopId);
    const folder = await ensureFolderPath(shopFolder.id, folderName);
    return { id: folder.id, path: `${ROOT_FOLDER_NAME} / ${sku.section.name} / ${sku.code} / Shop ${shop.etsyShopId} / ${folderName}` };
  } catch (err) {
    throw new UploadError(message(err, "Could not prepare Drive folder."));
  }
}

// --- Yukleme hazirligi -----------------------------------------------------------------------

/**
 * Secilen render'lar icin satirlari (pending) ve Drive resumable oturumlarini hazirlar. Dosya baytlari sunucudan gecmez.
 * Sira: istemcinin gonderdigi `items` dizisi; secilenlerin dizideki sirasi ilandaki sirasidir (rank 1..n).
 */
export async function prepareRun(raw: PrepareRunInput, origin: string): Promise<PrepareRunResult> {
  const parsed = prepareRunSchema.safeParse(raw);
  if (!parsed.success) throw new UploadError(parsed.error.issues[0]?.message ?? "Invalid request.");
  const v = parsed.data;
  await assertConnected();

  const plan = await getRenderPlan({ skuId: v.skuId, profileId: v.profileId });
  const profile = await prisma.listingProfile.findUnique({ where: { id: v.profileId }, select: { isActive: true } });
  if (!profile?.isActive) throw new UploadError("This profile is inactive.");

  const valid = new Set(planRenders(plan.designs, plan.mockups, plan.profile.colors).jobs.map((j) => j.key));
  const seen = new Set<string>();
  for (const it of v.items) {
    const key = renderKey(it.designId, it.blankMockupId);
    if (!valid.has(key)) throw new UploadError("An image does not match the SKU and profile. Refresh and try again.");
    if (seen.has(key)) throw new UploadError("Duplicate image selected.");
    seen.add(key);
  }

  const selected = v.items.filter((i) => i.selected);
  if (selected.length === 0) throw new UploadError("Select at least one mockup.");
  const budget = listingBudget(plan.fixedPhotos.length, selected.length);
  if (budget.over) {
    throw new UploadError(`Etsy allows ${budget.limit} images per listing. Selected ${selected.length} mockups and ${budget.fixed} fixed photos.`);
  }

  const folder = await ensureRunFolder(v.skuId, v.profileId);

  const runId = v.runId ?? randomUUID();
  const ordered = orderedRunItems(v.items);
  // A retry must not delete unfinished rows belonging to another run.
  let rows = await prisma.generatedMockup.findMany({ where: { runId } });
  if (rows.length === 0) {
    // Only expired, unverified rows are disposable. Never delete another active retry.
    await prisma.generatedMockup.deleteMany({ where: { skuId: v.skuId, profileId: v.profileId, runId: { not: runId }, status: { in: ["pending", "failed"] }, driveFileId: null, updatedAt: { lt: new Date(Date.now() - RUN_CHECKPOINT_TTL_MS) } } });
    const taken = new Set<string>();
    if (!v.trashPrevious) {
      const prev = await prisma.generatedMockup.findMany({
        where: { skuId: v.skuId, profileId: v.profileId, status: "uploaded" },
        select: { fileName: true },
      });
      for (const p of prev) taken.add(p.fileName.toLowerCase());
    }
    const designById = new Map(plan.designs.map((d) => [d.id, d]));
    const mockupById = new Map(plan.mockups.map((m) => [m.id, m]));
    const data = ordered.map((it, index) => {
      const design = designById.get(it.designId)!;
      const mockup = mockupById.get(it.blankMockupId)!;
      return {
        id: `${runId}-${index + 1}`,
        skuId: v.skuId,
        profileId: v.profileId,
        runId,
        designId: design.id,
        designNumber: design.number,
        blankMockupId: mockup.id,
        fileName: generatedFileName(plan.sku.code, design.number, mockup.colorValue, mockup.viewLabel, taken),
        sizeBytes: it.size,
        selected: it.selected,
        rank: it.selected ? index + 1 : 0,
        status: "pending",
      };
    });
    // Atomic insert; deterministic IDs protect against a repeated prepare request.
    try {
      await prisma.generatedMockup.createMany({ data });
    } catch (err) {
      rows = await prisma.generatedMockup.findMany({ where: { runId } });
      if (rows.length === 0) throw err;
    }
    if (rows.length === 0) rows = await prisma.generatedMockup.findMany({ where: { runId } });
  }
  const pending = unfinishedRunRows(rows, v.skuId, v.profileId, ordered);
  if (!pending) throw new MockupResumeConflict("This saved run no longer matches the selected images. Retry to start a new run.");
  try {
    // Already verified files stay uploaded and are part of the original finalization.
    const sessions = await mapLimit(pending, 4, (row) =>
      createResumableUpload({ name: row.fileName, parentId: folder.id, mimeType: JPEG, size: row.sizeBytes, origin }),
    );
    return {
      runId,
      folderPath: folder.path,
      completedCount: rows.length - pending.length,
      files: pending.map((row, i) => ({
        rowId: row.id,
        designId: row.designId,
        blankMockupId: row.blankMockupId,
        fileName: row.fileName,
        uploadUrl: sessions[i].uploadUrl,
        selected: row.selected,
      })),
    };
  } catch (err) {
    // Keep the database checkpoint even if creating a Drive upload session fails.
    throw new UploadError(message(err, "Could not start upload."));
  }
}

/** Yuklenen dosyayi Drive'dan dogrular (ust klasor + boyut) ve satiri "uploaded" yapar. Tekrar cagrilabilir. */
export async function completeGenerated(raw: { rowId: string; driveFileId: string }): Promise<void> {
  const parsed = completeFileSchema.safeParse(raw);
  if (!parsed.success) throw new UploadError(parsed.error.issues[0]?.message ?? "Invalid request.");
  const { rowId, driveFileId } = parsed.data;
  await assertConnected();

  const row = await prisma.generatedMockup.findUnique({ where: { id: rowId } });
  if (!row) throw new UploadError("File record not found.");
  if (row.status === "uploaded") {
    if (row.driveFileId === driveFileId) return;
    throw new UploadError("This file has already been verified.");
  }
  if (row.status === "trashed") throw new UploadError("This record is in the trash.");

  const fail = async (msg: string): Promise<never> => {
    await prisma.generatedMockup.updateMany({ where: { id: rowId, status: { in: ["pending", "failed"] } }, data: { status: "failed" } });
    throw new UploadError(msg);
  };

  const folder = await ensureRunFolder(row.skuId, row.profileId).catch((err: unknown) => fail(message(err, "Drive folder not found.")));
  let meta;
  try {
    meta = await getUploadedFile(driveFileId);
  } catch (err) {
    return fail(message(err, "Could not verify uploaded file."));
  }
  if (!meta.parents?.includes(folder.id)) return fail("The file is in the wrong folder.");
  if (Number(meta.size) !== row.sizeBytes) return fail("File size mismatch. The upload may be incomplete.");

  try {
    const saved = await prisma.generatedMockup.updateMany({
      where: { id: rowId, status: { in: ["pending", "failed"] }, driveFileId: null },
      data: { status: "uploaded", driveFileId: meta.id },
    });
    if (saved.count === 0) {
      const current = await prisma.generatedMockup.findUnique({ where: { id: rowId }, select: { status: true, driveFileId: true } });
      if (current?.status === "uploaded" && current.driveFileId === meta.id) return;
      throw new UploadError("This file has already been verified or removed.");
    }
  } catch {
    return fail("Could not save file. It may already be linked to another record.");
  }
}

export async function failGenerated(rowId: string): Promise<void> {
  await prisma.generatedMockup.updateMany({ where: { id: rowId, status: { in: ["pending", "failed"] } }, data: { status: "failed" } });
}

// --- Taslak ilan ----------------------------------------------------------------------------

/**
 * Calismanin yuklenmis dosyalariyla taslak ilani olusturur (yoksa) ya da gorsellerini degistirir:
 * secilen mockup'lar (sirayla) + profilin sabit fotograflari (onde/arkada) ve profil videosu.
 * Ardindan (istenirse) bu ozelligin onceki calismalarda olusturdugu dosyalar COPE tasinir (kalici silme yok).
 */
export async function finalizeRun(raw: { runId: string; trashPrevious: boolean }): Promise<FinalizeRunResult> {
  const parsed = finalizeRunSchema.safeParse(raw);
  if (!parsed.success) throw new UploadError("Invalid request.");
  const { runId, trashPrevious } = parsed.data;
  await assertConnected();

  const rows = await prisma.generatedMockup.findMany({ where: { runId }, orderBy: [{ rank: "asc" }, { designNumber: "asc" }] });
  if (rows.length === 0) throw new MockupResumeConflict("Generation record not found. Retry to start a new run.");
  const { skuId, profileId } = rows[0];
  const startedAt = new Date(Math.min(...rows.map((r) => r.createdAt.getTime())));
  const newer = await prisma.generatedMockup.findFirst({ where: { skuId, profileId, runId: { not: runId }, createdAt: { gt: startedAt }, status: "uploaded" } });
  if (newer) throw new MockupResumeConflict("A newer mockup run exists. Retry to start a new run.");
  const warnings: string[] = [];

  const selected = rows.filter((r) => r.selected).sort((a, b) => a.rank - b.rank);
  const notUploaded = selected.filter((r) => r.status !== "uploaded" || !r.driveFileId);
  if (selected.length === 0) throw new UploadError("No mockups selected for this listing.");
  if (notUploaded.length > 0) throw new UploadError(`Could not upload ${notUploaded.length} mockups to Drive. Listing unchanged. Try again.`);
  const unsavedExtra = rows.filter((r) => !r.selected && r.status !== "uploaded").length;
  if (unsavedExtra > 0) warnings.push(`Could not save ${unsavedExtra} unselected images to Drive.`);

  const plan = await getRenderPlan({ skuId, profileId });
  const budget = listingBudget(plan.fixedPhotos.length, selected.length);
  if (budget.over) throw new UploadError(`Etsy allows up to ${budget.limit} images per listing.`);

  // Sabit fotograflarin Drive kimlikleri
  const fixedRows = await prisma.profileMedia.findMany({
    where: { id: { in: plan.fixedPhotos.map((p) => p.id) } },
    select: { id: true, driveFileId: true },
  });
  const fixedDrive = new Map(fixedRows.map((f) => [f.id, f.driveFileId]));
  const fixed = plan.fixedPhotos.flatMap((p) => {
    const id = p.driveFileId ?? fixedDrive.get(p.id);
    return id ? [id] : [];
  });
  const videoRow = plan.video ? await prisma.profileMedia.findUnique({ where: { id: plan.video.id }, select: { driveFileId: true } }) : null;
  const videoDriveFileId = videoRow?.driveFileId ?? null;

  // Taslak ilan: yoksa olustur
  let listing = await prisma.listing.findFirst({ where: { skuId, profileId }, select: { id: true } });
  let listingCreated = false;
  if (!listing) {
    try {
      const outcome = await createDrafts({ skuIds: [skuId], profileIds: [profileId] });
      listing = await prisma.listing.findFirst({ where: { skuId, profileId }, select: { id: true } });
      if (!listing) {
        const reason = outcome.skippedNoColors[0]?.reason ?? outcome.failed[0]?.reason ?? "bilinmeyen neden";
        throw new UploadError(`Could not create draft: ${reason}`);
      }
      listingCreated = outcome.created > 0;
    } catch (err) {
      if (err instanceof DraftError) throw new UploadError(err.message);
      throw err;
    }
  }
  if (!listing) throw new UploadError("Draft listing not found.");

  // Mockup gorselinin rengi (etkin profil rengi): Etsy varyasyon gorselleri icin ilan gorseline yazilir.
  const colorOf = new Map(plan.mockups.map((m) => [m.id, m.colorValue]));
  const ordered = composeListingImages(
    selected.map((r) => ({ driveFileId: r.driveFileId!, colorValue: colorOf.get(r.blankMockupId) ?? null })),
    fixed,
    plan.profile.fixedPhotosPosition,
  ).map((x) =>
    x.kind === "mockup"
      ? { driveFileId: x.item.driveFileId, source: "mockup" as const, colorValue: x.item.colorValue }
      : { driveFileId: x.item, source: "fixed" as const },
  );
  const ok = await replaceListingDriveMedia(listing.id, ordered, videoDriveFileId);
  if (!ok) throw new UploadError("Draft listing not found.");

  // Onceki calismalarin dosyalari (yalnizca bu ozelligin yukledikleri) cope
  let trashed = 0;
  if (trashPrevious) {
    const previous = await prisma.generatedMockup.findMany({
      where: { skuId, profileId, runId: { not: runId }, createdAt: { lt: startedAt }, status: "uploaded", driveFileId: { not: null } },
    });
    for (const p of previous) {
      try {
        await trashFile(p.driveFileId!);
      } catch (err) {
        if (!(err instanceof DriveError && err.status === 404)) {
          warnings.push(`Could not move ${p.fileName} to trash: ${message(err, "unknown error")}`);
          continue;
        }
      }
      await prisma.generatedMockup.update({ where: { id: p.id }, data: { status: "trashed" } });
      trashed++;
    }
  }
  await prisma.generatedMockup.deleteMany({ where: { runId, status: { in: ["pending", "failed"] }, driveFileId: null } });

  return { listingId: listing.id, listingCreated, imageCount: ordered.length, hasVideo: videoDriveFileId !== null, trashed, warnings };
}
