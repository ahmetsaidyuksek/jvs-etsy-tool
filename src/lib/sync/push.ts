import "server-only";
import { loadCatalogRegistry } from "@/lib/brand-catalog/tree";
import { parseProfileModels } from "@/lib/brand-catalog/multi-profile";
import { createHash, randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import type { EtsyApi } from "@/lib/etsy/client";
import { EtsyApiError, describeEtsyApiError } from "@/lib/etsy/errors";
import { EncodeError } from "@/lib/etsy/encode";
import { EtsyOwnershipError, IMPORTED_LISTING_MESSAGE } from "@/lib/etsy/ownership-core";
import { req, type EtsyRequestBody, type EtsyRequestSpec } from "@/lib/etsy/requests";
import type {
  CreateDraftListingInput,
  UpdateInventoryInput,
  UpdateListingInput,
  UpdateListingPropertyInput,
  UpdatePersonalizationInput,
} from "@/lib/etsy/types";
import { VIDEO_MAX_BYTES, VIDEO_MIME_TYPES } from "@/lib/etsy/limits";
import { toEtsyQuestions } from "@/lib/personalization";
import type { ListingDTO } from "@/lib/listing-types";
import { getListing, recordEtsyListingCreated } from "@/lib/repositories/listings";
import { recordEtsySectionCreated } from "@/lib/repositories/sections";
import { getListingDefaults } from "@/lib/settings";
import { DriveError } from "@/lib/drive/errors";
import { SyncError } from "./errors";
import {
  ETSY_IMAGE_MIME,
  MAX_IMAGE_DOWNLOAD_BYTES,
  MAX_VIDEO_DOWNLOAD_BYTES,
  safeFileName,
  type MediaMeta,
  type MediaSource,
} from "./media";
import { checkListingReadiness } from "@/lib/readiness/check";
import { isEtsySupportedLanguage, TRANSLATION_TARGETS } from "@/lib/translations/languages";
import { validateTranslation, type TranslationInput } from "@/lib/translations/resolve";
import { generateFromProfile, getListingTranslations } from "@/lib/translations/service";
import { buildFallbackPersonalization, resolveListing, type ResolvedListing } from "./payload";
import { collectPropertyValues, describeVariationImages, planVariationImages, toVariationImageItems, type ColorImage } from "./variation-images";

type Id = number | string;

// --- Adimlar ve gunluk ----------------------------------------------------------------------

export const STEP_IDS = ["section", "listing", "inventory", "images", "variationImages", "video", "personalization", "properties", "translations", "reconcile"] as const;
export type StepId = (typeof STEP_IDS)[number];

export const STEP_TITLES: Record<StepId, string> = {
  section: "Bölüm",
  listing: "İlan oluşturma/güncelleme",
  inventory: "Fiyat, adet ve SKU (envanter)",
  images: "Görseller",
  variationImages: "Varyasyon görselleri",
  video: "Video",
  personalization: "Kişiselleştirme",
  properties: "Kategori özellikleri",
  translations: "Çeviriler",
  reconcile: "Doğrulama",
};

export type PersonalizationMode = "multi" | "fallback" | "none";

export type PushLogStep = { id: StepId; status: "pending" | "running" | "ok" | "error" | "skipped"; at: string; error?: string; detail?: string };
export type PushLog = {
  v: 1;
  runId: string;
  startedAt: string;
  finishedAt?: string;
  fingerprint: string;
  personalizationMode: PersonalizationMode | null;
  steps: PushLogStep[];
  warnings: string[];
};

export function parsePushLog(raw: string | null | undefined): PushLog | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as PushLog;
    return p && p.v === 1 && Array.isArray(p.steps) ? p : null;
  } catch {
    return null;
  }
}

// --- Deneme (plan) tipleri -------------------------------------------------------------------

export type PlanRequest = {
  /** true: okuma (GET); false: yazma */
  read: boolean;
  op: string;
  method: string;
  path: string;
  query?: Record<string, string>;
  body: EtsyRequestBody;
  note?: string;
};
export type PlanStep = {
  id: StepId;
  title: string;
  /** Atlanma nedeni (onceki denemede tamamlandi / uygulanamaz) */
  skipped?: string;
  requests: PlanRequest[];
  /** Ana istek reddedilirse denenecek yedek istekler (gonderilmez) */
  alternatives: PlanRequest[];
  notes: string[];
};
export type PushPlan = {
  listingId: string;
  title: string;
  isNew: boolean;
  etsyListingId: string | null;
  ok: boolean;
  errors: string[];
  warnings: string[];
  steps: PlanStep[];
  personalization: { mode: PersonalizationMode; dropped: string[] };
  shopId: string | null;
};

// --- Etsy yazma islemleri: gercek / deneme ----------------------------------------------------

type ImageFile = { filename: string; contentType: string; size: number | null; rank: number; altText?: string; data: Buffer | null };
type VideoFile = { filename: string; contentType: string; size: number | null; data: Buffer | null };

interface PushOps {
  createShopSection(title: string): Promise<Id>;
  createDraftListing(input: CreateDraftListingInput): Promise<Id>;
  updateListing(id: Id, input: UpdateListingInput): Promise<void>;
  updateInventory(id: Id, input: UpdateInventoryInput): Promise<void>;
  uploadImage(id: Id, f: ImageFile): Promise<Id>;
  deleteImage(id: Id, imageId: Id): Promise<void>;
  setVariationImages(id: Id, items: { property_id: Id; value_id: Id; image_id: Id }[]): Promise<void>;
  uploadVideo(id: Id, f: VideoFile): Promise<Id>;
  deleteVideo(id: Id, videoId: Id): Promise<void>;
  setPersonalization(id: Id, input: UpdatePersonalizationInput): Promise<void>;
  deletePersonalization(id: Id): Promise<void>;
  setProperty(id: Id, propertyId: number, input: UpdateListingPropertyInput): Promise<void>;
  /** Ceviri: once PUT (guncelle); Etsy 404 verirse (ceviri yok) POST (olustur). Donus: "updated" | "created" */
  upsertTranslation(id: Id, language: string, input: TranslationInput): Promise<"updated" | "created">;
}

function realOps(api: EtsyApi): PushOps {
  const n = (v: Id) => Number(v);
  return {
    createShopSection: async (title) => (await api.createShopSection(title)).shop_section_id,
    createDraftListing: async (input) => (await api.createDraftListing(input)).listing_id,
    updateListing: async (id, input) => void (await api.updateListing(n(id), input)),
    updateInventory: async (id, input) => void (await api.updateListingInventory(n(id), input)),
    uploadImage: async (id, f) => {
      if (!f.data) throw new SyncError("Görsel verisi yok.");
      return (await api.uploadListingImage(n(id), { data: f.data, filename: f.filename, contentType: f.contentType, rank: f.rank, altText: f.altText })).listing_image_id;
    },
    deleteImage: (id, imageId) => api.deleteListingImage(n(id), n(imageId)),
    setVariationImages: (id, items) =>
      api.updateVariationImages(n(id), { variation_images: items.map((i) => ({ property_id: n(i.property_id), value_id: n(i.value_id), image_id: n(i.image_id) })) }),
    uploadVideo: async (id, f) => {
      if (!f.data) throw new SyncError("Video verisi yok.");
      return (await api.uploadListingVideo(n(id), { data: f.data, filename: f.filename, contentType: f.contentType })).video_id;
    },
    deleteVideo: (id, videoId) => api.deleteListingVideo(n(id), n(videoId)),
    setPersonalization: (id, input) => api.updateListingPersonalization(n(id), input),
    deletePersonalization: (id) => api.deleteListingPersonalization(n(id)),
    setProperty: (id, pid, input) => api.updateListingProperty(n(id), pid, input),
    upsertTranslation: async (id, language, input) => {
      try {
        await api.updateListingTranslation(n(id), language, input);
        return "updated";
      } catch (err) {
        if (!(err instanceof EtsyApiError && err.source === "etsy" && err.status === 404)) throw err;
      }
      await api.createListingTranslation(n(id), language, input);
      return "created";
    },
  };
}

type Recorder = {
  record(spec: EtsyRequestSpec, read: boolean, note?: string): void;
};

/** Deneme: ayni istek tanimlarini (requests.ts) uretir ama hicbir sey gondermez. */
function planOps(shop: Id, rec: Recorder): PushOps {
  let imageSeq = 0;
  const w = (spec: EtsyRequestSpec, note?: string) => rec.record(spec, false, note);
  return {
    createShopSection: async (title) => (w(req.createShopSection(shop, title)), "{shop_section_id}"),
    createDraftListing: async (input) => (w(req.createDraftListing(shop, input)), "{listing_id}"),
    updateListing: async (id, input) => w(req.updateListing(shop, id, input)),
    updateInventory: async (id, input) => w(req.updateListingInventory(id, input)),
    uploadImage: async (id, f) => (w(req.uploadListingImage(shop, id, f)), `{new_image_${++imageSeq}}`),
    deleteImage: async (id, imageId) => w(req.deleteListingImage(shop, id, imageId)),
    setVariationImages: async (id, items) => w(req.updateVariationImages(shop, id, { variation_images: items })),
    uploadVideo: async (id, f) => (w(req.uploadListingVideo(shop, id, f)), "{new_video_id}"),
    deleteVideo: async (id, videoId) => w(req.deleteListingVideo(shop, id, videoId)),
    setPersonalization: async (id, input) => w(req.updateListingPersonalization(shop, id, input)),
    deletePersonalization: async (id) => w(req.deleteListingPersonalization(shop, id)),
    setProperty: async (id, pid, input) => w(req.updateListingProperty(shop, id, pid, input)),
    upsertTranslation: async (id, language, input) => (w(req.updateListingTranslation(shop, id, language, input)), "updated"),
  };
}

// --- Hata metni --------------------------------------------------------------------------------

export class PushStepError extends Error {
  readonly step: StepId;
  constructor(step: StepId, message: string) {
    super(`${STEP_TITLES[step]}: ${message}`);
    this.name = "PushStepError";
    this.step = step;
  }
}

export function describeError(err: unknown): string {
  if (err instanceof EtsyApiError) return describeEtsyApiError(err);
  if (err instanceof SyncError || err instanceof EtsyOwnershipError || err instanceof EncodeError || err instanceof DriveError) return err.message;
  if (err instanceof Error) return `Beklenmeyen hata: ${err.message}`.slice(0, 300);
  return "Bilinmeyen hata";
}

// --- Yurutucu -------------------------------------------------------------------------------------

export type PushDeps = { api: EtsyApi; media: MediaSource; shopId: string | null };

const inFlight = new Set<string>();
const STALE_RUNNING_MS = 10 * 60_000;
const isPlaceholder = (v: Id) => typeof v === "string" && v.startsWith("{");

function fingerprintOf(parts: unknown): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
}

function imageFileName(meta: MediaMeta, index: number, ext: string): string {
  return `${String(index + 1).padStart(2, "0")}-${safeFileName(meta.name, "image", ext)}`;
}

/**
 * Tek yurutucu: gercek gonderim ve deneme AYNI kodu calistirir; yalnizca "ops" farklidir. Boylece deneme planindaki
 * istek sirasi gercek gonderimle ayni olur. dry=true iken Etsy'ye yazma ve veritabani yazimi yoktur (okumalar yapilir).
 */
async function drive(localId: string, deps: PushDeps, dry: boolean): Promise<PushPlan> {
  const { api, media } = deps;
  const listingMaybe = await getListing(localId);
  if (!listingMaybe) throw new SyncError("İlan bulunamadı.");
  const listing: ListingDTO = listingMaybe;
  const rowMaybe = await prisma.listing.findUnique({
    where: { id: localId },
    select: { etsyListingId: true, pushLog: true, lastPushMode: true, etsyVideoId: true, etsyVideoDriveFileId: true },
  });
  if (!rowMaybe) throw new SyncError("İlan bulunamadı.");
  const row: NonNullable<typeof rowMaybe> = rowMaybe;
  const defaults = await getListingDefaults();
  const sectionRow = listing.sectionId ? await prisma.section.findUnique({ where: { id: listing.sectionId } }) : null;
  // Sablon kodlari ({sku}, {section}, {designs}) gonderim anindaki guncel SKU/bolum verisiyle cozulur
  const skuRow = listing.skuId
    ? await prisma.sku.findUnique({ where: { id: listing.skuId }, select: { code: true, _count: { select: { designs: true } } } })
    : null;
  await loadCatalogRegistry();
  const profileRow = listing.profileId ? await prisma.listingProfile.findUnique({ where: { id: listing.profileId }, select: { catalogStyle: true, catalogModels: true } }) : null;
  const template = { skuCode: skuRow?.code ?? listing.sku, sectionName: sectionRow?.name ?? null, designCount: skuRow?._count.designs ?? null, catalogStyle: profileRow?.catalogStyle ?? null, catalogModels: parseProfileModels(profileRow?.catalogModels) };

  const steps: PlanStep[] = STEP_IDS.map((id) => ({ id, title: STEP_TITLES[id], requests: [], alternatives: [], notes: [] }));
  const stepOf = (id: StepId) => steps.find((s) => s.id === id)!;
  let current: StepId = "section";
  const shop: Id = deps.shopId ?? "{shop_id}";
  const recorder: Recorder = {
    record(spec, read, note) {
      stepOf(current).requests.push({ read, op: spec.op, method: spec.method, path: spec.path, query: spec.query, body: spec.body, note });
    },
  };
  const ops: PushOps = dry ? planOps(shop, recorder) : realOps(api);
  /** Okuma: gercekten yapilir (karar icin gerekirse); deneme planinda da listelenir. */
  const noteRead = (spec: EtsyRequestSpec) => {
    if (dry) recorder.record(spec, true);
  };

  const plan: PushPlan = {
    listingId: localId,
    title: listing.title,
    isNew: !row.etsyListingId,
    etsyListingId: row.etsyListingId,
    ok: true,
    errors: [],
    warnings: [],
    steps,
    personalization: { mode: "none", dropped: [] },
    shopId: deps.shopId,
  };

  // Kimlik ve sahiplik: iceri aktarilan ilan hicbir zaman gonderilmez.
  const baseResolved = resolveListing(listing, {
    defaults,
    etsySectionId: sectionRow?.etsySectionId ?? undefined,
    template,
  });
  if (listing.origin === "imported") {
    if (!dry) throw new SyncError(IMPORTED_LISTING_MESSAGE);
    plan.ok = false;
    plan.errors = baseResolved.errors;
    return plan;
  }
  if (listing.state !== "draft") plan.warnings.push(`Yerel durum "${listing.state}": uygulama ilanı yayınlamaz; Etsy'de taslak kalır (yayınlamayı Etsy panelinden yapın).`);
  plan.warnings.push(...baseResolved.warnings);
  if (row.etsyListingId && listing.styles.length) plan.warnings.push("Stiller Etsy'de yalnızca ilan oluşturulurken gönderilebilir; güncellemede gönderilmez.");
  if (listing.videoDriveFileId) plan.warnings.push("Video süresi (5–15 sn) uygulamada doğrulanamaz; Etsy yüklemede doğrular.");

  // Gorsel/video meta dogrulamasi (yalnizca meta: bayt indirilmez) - hata varsa hicbir yazma yapilmaz
  const locals = [...listing.images].sort((a, b) => a.rank - b.rank);
  const imageMeta = new Map<string, MediaMeta>();
  const mediaErrors: string[] = [];
  for (const [idx, img] of locals.entries()) {
    if (img.etsyImageId) continue; // zaten Etsy'de (varsa); eksikse yuklenirken yeniden okunur
    try {
      const meta = img.driveFileId ? await media.describeDrive(img.driveFileId) : await media.describeUrl(img.url);
      imageMeta.set(img.id, meta);
      if (!ETSY_IMAGE_MIME[meta.mimeType]) mediaErrors.push(`Görsel ${idx + 1}: "${meta.mimeType}" desteklenmiyor (Etsy yalnızca JPG, PNG, GIF kabul eder; WebP'yi JPG olarak yeniden yükleyin).`);
      else if (meta.size != null && meta.size > MAX_IMAGE_DOWNLOAD_BYTES) mediaErrors.push(`Görsel ${idx + 1}: ${(meta.size / 1048576).toFixed(1)} MB; en fazla 20 MB olabilir.`);
    } catch (err) {
      mediaErrors.push(`Görsel ${idx + 1}: ${describeError(err)}`);
    }
  }
  let videoMeta: MediaMeta | null = null;
  const videoUpToDate = Boolean(
    listing.videoDriveFileId && row.etsyVideoId && row.etsyVideoDriveFileId === listing.videoDriveFileId,
  );
  if (listing.videoDriveFileId && !videoUpToDate) {
    try {
      videoMeta = await media.describeDrive(listing.videoDriveFileId);
      if (!(VIDEO_MIME_TYPES as readonly string[]).includes(videoMeta.mimeType)) mediaErrors.push("Video MP4 veya MOV olmalı.");
      if (videoMeta.size != null && videoMeta.size > VIDEO_MAX_BYTES) mediaErrors.push("Video çok büyük (en fazla 100 MB).");
    } catch (err) {
      mediaErrors.push(`Video: ${describeError(err)}`);
    }
  }

  // "Yayina hazirlik" hatalari da engeller (ornegin gorselsiz ilan); gonderim dogrulamasiyla ayni olanlar tekrarlanmaz.
  const readinessErrors = checkListingReadiness(listing, { defaults, template })
    .items.filter((i) => i.level === "error" && !baseResolved.errors.includes(i.message))
    .map((i) => i.message);
  const allErrors = [...baseResolved.errors, ...readinessErrors, ...mediaErrors];
  if (allErrors.length) {
    if (!dry) {
      const message = allErrors.join(" ").slice(0, 600);
      await prisma.listing.update({ where: { id: localId }, data: { syncStatus: "error", syncError: message } }).catch(() => undefined);
      throw new SyncError(message);
    }
    plan.ok = false;
    plan.errors = allErrors;
    return plan;
  }

  // Kisisellestirme modu (dogrulandi; deneme icin "multi" varsayilir)
  const questions = listing.personalization;
  const fallback = questions.length ? buildFallbackPersonalization(questions) : null;
  plan.personalization = { mode: questions.length ? "multi" : "none", dropped: fallback?.dropped ?? [] };

  // Parmak izi: ayni icerikle tekrar denemede tamamlanan adimlar atlanir
  const fingerprint = fingerprintOf({
    create: baseResolved.create,
    inventory: baseResolved.inventory,
    images: locals.map((i) => [i.driveFileId ?? i.url, i.rank, i.altText, i.colorValue]),
    video: listing.videoDriveFileId,
    questions,
    attrs: listing.attributes,
    section: sectionRow ? [sectionRow.id, sectionRow.name] : null,
  });
  const prev = parsePushLog(row.pushLog);
  if (!dry && prev && prev.steps.some((s) => s.status === "running") && !prev.finishedAt) {
    const age = Date.now() - new Date(prev.steps.find((s) => s.status === "running")!.at).getTime();
    if (age < STALE_RUNNING_MS) throw new SyncError("Bu ilan şu anda Etsy'ye gönderiliyor; birkaç dakika sonra tekrar deneyin.");
  }
  const completed = new Set<StepId>();
  if (prev && prev.fingerprint === fingerprint && prev.steps.some((s) => s.status === "error")) {
    for (const s of prev.steps) if (s.status === "ok") completed.add(s.id);
  }

  // Varyasyon gorselleri idempotent (tam degistirme) ve hata verse de gonderimi bozmaz: onceki denemede "tamam" sayilsa da her seferinde yeniden denenir.
  completed.delete("variationImages");
  // Ceviriler de her gonderimde yeniden gonderilir (idempotent PUT; hata gonderimi bozmaz).
  completed.delete("translations");

  const log: PushLog = {
    v: 1,
    runId: randomUUID(),
    startedAt: new Date().toISOString(),
    fingerprint,
    personalizationMode: null,
    steps: STEP_IDS.map((id) => ({ id, status: "pending" as const, at: new Date().toISOString() })),
    warnings: [],
  };
  const logStep = (id: StepId) => log.steps.find((s) => s.id === id)!;
  log.warnings.push(...baseResolved.warnings);
  async function saveLog() {
    if (dry) return;
    await prisma.listing.update({ where: { id: localId }, data: { pushLog: JSON.stringify(log) } });
  }

  let etsyId: Id | null = row.etsyListingId ? Number(row.etsyListingId) : null;
  let etsySectionId: Id | null = sectionRow?.etsySectionId ? Number(sectionRow.etsySectionId) : null;
  let resolved: ResolvedListing = baseResolved;
  let personalizationMode: PersonalizationMode = completed.has("personalization") ? (prev?.personalizationMode ?? "none") : "none";
  let finalImageCount = locals.length;
  /** Yerel gorsel kimligi -> Etsy gorsel kimligi (ya da deneme yer tutucusu); varyasyon gorselleri icin */
  const imageRefById = new Map<string, string>();

  const withSection = (r: ResolvedListing): ResolvedListing => {
    if (etsySectionId == null) return r;
    return {
      ...r,
      create: r.create ? { ...r.create, shop_section_id: etsySectionId as number } : r.create,
      update: { ...r.update, shop_section_id: etsySectionId as number },
    };
  };

  async function runStep(id: StepId, fn: () => Promise<void>) {
    current = id;
    if (completed.has(id)) {
      stepOf(id).skipped = "Önceki denemede tamamlandı (aynı içerik); atlanır.";
      logStep(id).status = "skipped";
      return;
    }
    const st = logStep(id);
    st.status = "running";
    st.at = new Date().toISOString();
    await saveLog();
    try {
      await fn();
      st.status = "ok";
      st.at = new Date().toISOString();
      await saveLog();
    } catch (err) {
      const message = describeError(err);
      st.status = "error";
      st.error = message;
      st.at = new Date().toISOString();
      log.finishedAt = new Date().toISOString();
      await saveLog();
      throw new PushStepError(id, message);
    }
  }

  async function body() {
    // 1) Bolum
    await runStep("section", async () => {
      if (!sectionRow) {
        stepOf("section").skipped = "İlanın bölümü yok.";
        return;
      }
      if (sectionRow.etsySectionId) {
        stepOf("section").notes.push(`Mevcut Etsy bölümü #${sectionRow.etsySectionId} atanır (${sectionRow.origin === "imported" ? "içe aktarılan: yalnızca atanır, değiştirilmez" : "uygulamanın oluşturduğu bölüm"}).`);
        return;
      }
      if (sectionRow.origin !== "app") throw new SyncError("Bölüm Etsy'ye bağlı değil ve uygulamanın bölümü değil.");
      noteRead(req.getShopSections(shop));
      const remote = await api.getShopSections();
      const title = sectionRow.name.trim().toLowerCase();
      const same = remote.find((s) => (s.title ?? "").trim().toLowerCase() === title);
      if (same) {
        // Etsy'de ayni adli bolum zaten var: yenisi olusturulmaz; atanir ve "imported" olarak baglanir (degistirilmez).
        etsySectionId = same.shop_section_id;
        stepOf("section").notes.push(`Etsy'de "${same.title}" bölümü zaten var (#${same.shop_section_id}); oluşturulmaz, yalnızca atanır ve içe aktarılmış sayılır.`);
        if (!dry) await prisma.section.update({ where: { id: sectionRow.id }, data: { etsySectionId: String(same.shop_section_id), origin: "imported" } });
        return;
      }
      const created = await ops.createShopSection(sectionRow.name.trim());
      etsySectionId = created;
      if (!dry) await recordEtsySectionCreated(sectionRow.id, created);
    });
    resolved = withSection(resolveListing(listing, { defaults, etsySectionId: undefined, template }));

    // 2) Ilan (olustur ya da guncelle)
    await runStep("listing", async () => {
      if (!resolved.create) throw new SyncError("Gönderim yükü oluşturulamadı.");
      if (etsyId == null) {
        etsyId = await ops.createDraftListing(resolved.create);
        if (!dry) await recordEtsyListingCreated(localId, etsyId); // sonraki adimlar basarisiz olsa da kopya olusmasin
      } else {
        await ops.updateListing(etsyId, resolved.update);
      }
    });
    if (etsyId == null) {
      // Ilan adimi onceki denemede tamamlandi ama kimlik yok: olmamali
      throw new PushStepError("listing", "Etsy ilan kimliği bulunamadı.");
    }
    const id = etsyId;

    // 3) Envanter
    await runStep("inventory", async () => {
      if (!resolved.inventory) throw new SyncError("Envanter oluşturulamadı.");
      await ops.updateInventory(id, resolved.inventory);
    });

    // 4) Gorseller
    await runStep("images", async () => {
      const exists = !isPlaceholder(id);
      if (exists) noteRead(req.getListingImages(id));
      const remote = exists ? await api.getListingImages(Number(id)) : [];
      const remoteIds = new Set(remote.map((r) => String(r.listing_image_id)));
      const keep = new Set(locals.filter((i) => i.etsyImageId && remoteIds.has(i.etsyImageId)).map((i) => i.etsyImageId as string));
      for (const r of remote) {
        if (!keep.has(String(r.listing_image_id))) await ops.deleteImage(id, r.listing_image_id);
      }
      const finalIds: string[] = [];
      let uploaded = 0;
      for (const [idx, img] of locals.entries()) {
        if (img.etsyImageId && keep.has(img.etsyImageId)) {
          finalIds.push(img.etsyImageId);
          imageRefById.set(img.id, img.etsyImageId);
          continue;
        }
        if (!dry && img.etsyImageId) await prisma.listingImage.update({ where: { id: img.id }, data: { etsyImageId: null } });
        let meta = imageMeta.get(img.id);
        if (!meta) meta = img.driveFileId ? await media.describeDrive(img.driveFileId) : await media.describeUrl(img.url);
        const ext = ETSY_IMAGE_MIME[meta.mimeType];
        if (!ext) throw new SyncError(`Görsel ${idx + 1}: "${meta.mimeType}" desteklenmiyor (yalnızca JPG, PNG, GIF).`);
        let data: Buffer | null = null;
        if (!dry) {
          const blob = img.driveFileId ? await media.downloadDrive(img.driveFileId, MAX_IMAGE_DOWNLOAD_BYTES) : await media.downloadUrl(img.url, MAX_IMAGE_DOWNLOAD_BYTES);
          data = blob.body;
        }
        const newId = await ops.uploadImage(id, {
          filename: imageFileName(meta, idx, ext),
          contentType: meta.mimeType,
          size: data ? data.byteLength : meta.size,
          rank: idx + 1,
          altText: img.altText ?? undefined,
          data,
        });
        if (!dry) await prisma.listingImage.update({ where: { id: img.id }, data: { etsyImageId: String(newId) } });
        finalIds.push(String(newId));
        imageRefById.set(img.id, String(newId));
        uploaded++;
      }
      finalImageCount = finalIds.length;
      // Siralama: korunan gorsel varsa ve yeni yuklenen/sira degisen varsa image_ids ile sirayi kesinlestir
      const keptRemoteOrder = [...remote].sort((a, b) => a.rank - b.rank).map((r) => String(r.listing_image_id)).filter((x) => keep.has(x));
      const keptLocalOrder = finalIds.filter((x) => keep.has(x));
      const orderDiffers = keptRemoteOrder.join(",") !== keptLocalOrder.join(",");
      if (keep.size > 0 && (uploaded > 0 || orderDiffers)) {
        await ops.updateListing(id, { image_ids: finalIds as unknown as number[] });
      }
    });

    // 4b) Varyasyon gorselleri: her renk icin o renkteki ilk (en kucuk sirali) mockup gorseli (Etsy updateVariationImages).
    // Yalnizca uygulamanin kendi ilani (sahiplik kilidi istemcide); hata verirse uyari yazilir, gonderim basarisiz SAYILMAZ.
    await runStep("variationImages", async () => {
      const st = stepOf("variationImages");
      if (!locals.some((i) => i.colorValue)) {
        st.skipped = "Renk bilgisi olan mockup görseli yok.";
        return;
      }
      const warn = (m: string) => {
        log.warnings.push(m);
        if (dry) plan.warnings.push(m);
      };
      try {
        let refs: ColorImage[];
        let propValues: ReturnType<typeof collectPropertyValues>;
        if (dry) {
          refs = locals.map((img, idx) => ({ colorValue: img.colorValue, imageRef: imageRefById.get(img.id) ?? img.etsyImageId, rank: idx + 1 }));
          noteRead(req.getListingInventory(id));
          propValues = collectPropertyValues(resolved.inventory?.products ?? []);
        } else {
          const rows = await prisma.listingImage.findMany({ where: { listingId: localId }, select: { colorValue: true, etsyImageId: true, rank: true }, orderBy: { rank: "asc" } });
          refs = rows.map((r) => ({ colorValue: r.colorValue, imageRef: r.etsyImageId, rank: r.rank }));
          propValues = collectPropertyValues((await api.getListingInventory(Number(id))).products);
        }
        const vplan = planVariationImages(refs, propValues);
        if (vplan.unmatched.length > 0) warn(`Varyasyon görseli atlandı (renk Etsy envanterinde yok): ${vplan.unmatched.join(", ")}.`);
        if (vplan.entries.length === 0 || vplan.propertyId == null) {
          st.skipped = "Envanterdeki renklerle eşleşen mockup görseli yok.";
          return;
        }
        st.notes.push(`Varyasyon görselleri (${vplan.propertyName || `ozellik ${vplan.propertyId}`}): ${describeVariationImages(vplan).join(" · ")}.`);
        if (dry) {
          await ops.setVariationImages(
            id,
            vplan.entries.map((e) => ({ property_id: vplan.propertyId as number, value_id: e.valueId ?? `{value_id:${e.value}}`, image_id: e.imageRef })),
          );
          return;
        }
        const { items, skipped } = toVariationImageItems(vplan);
        if (skipped.length > 0) warn(`Varyasyon görseli atlandı (Etsy değer/görsel kimliği bulunamadı): ${skipped.join(", ")}.`);
        if (items.length === 0) return;
        await ops.setVariationImages(id, items);
      } catch (err) {
        warn(`Varyasyon görselleri gönderilemedi (ilan yine de gönderildi): ${describeError(err)}`);
      }
    });

    // 5) Video
    await runStep("video", async () => {
      const exists = !isPlaceholder(id);
      if (!listing.videoDriveFileId && !row.etsyVideoId) {
        stepOf("video").skipped = "İlanda video yok.";
        return;
      }
      if (exists) noteRead(req.getListingVideos(id));
      const remote = exists ? await api.getListingVideos(Number(id)) : [];
      if (!listing.videoDriveFileId) {
        for (const v of remote.filter((x) => String(x.video_id) === row.etsyVideoId)) await ops.deleteVideo(id, v.video_id);
        if (!dry) await prisma.listing.update({ where: { id: localId }, data: { etsyVideoId: null, etsyVideoDriveFileId: null } });
        return;
      }
      if (videoUpToDate && remote.some((v) => String(v.video_id) === row.etsyVideoId)) {
        stepOf("video").skipped = "Video Etsy'de güncel.";
        return;
      }
      const meta = videoMeta ?? (await media.describeDrive(listing.videoDriveFileId));
      // Degisen video: eskisi once silinir (Etsy ilan basina 1 video; TODO(verify))
      for (const v of remote) await ops.deleteVideo(id, v.video_id);
      let data: Buffer | null = null;
      if (!dry) data = (await media.downloadDrive(listing.videoDriveFileId, MAX_VIDEO_DOWNLOAD_BYTES)).body;
      const filename = safeFileName(meta.name, "video", meta.mimeType === "video/quicktime" ? "mov" : "mp4");
      const vid = await ops.uploadVideo(id, { filename, contentType: meta.mimeType, size: data ? data.byteLength : meta.size, data });
      if (!dry) await prisma.listing.update({ where: { id: localId }, data: { etsyVideoId: String(vid), etsyVideoDriveFileId: listing.videoDriveFileId } });
    });

    // 6) Kisisellestirme (coklu; reddedilirse tek metin sorusuna dus)
    await runStep("personalization", async () => {
      if (questions.length === 0) {
        if (row.lastPushMode === "multi" || row.lastPushMode === "fallback") {
          await ops.deletePersonalization(id);
          stepOf("personalization").notes.push("İlanda artık soru yok; Etsy'deki kişiselleştirme silinir.");
        } else stepOf("personalization").skipped = "Kişiselleştirme yok.";
        personalizationMode = "none";
        return;
      }
      const multi: UpdatePersonalizationInput = { personalization_questions: toEtsyQuestions(questions) };
      if (dry) {
        await ops.setPersonalization(id, multi);
        personalizationMode = "multi";
        if (fallback) {
          const fb = planOps(shop, { record: (spec, read, note) => stepOf("personalization").alternatives.push({ read, op: spec.op, method: spec.method, path: spec.path, query: spec.query, body: spec.body, note }) });
          await fb.setPersonalization(id, { personalization_questions: fallback.body });
          stepOf("personalization").notes.push(
            `Etsy çoklu soruyu/açılır listeyi reddederse otomatik olarak yedek istek denenir${fallback.dropped.length ? `; atılacak sorular: ${fallback.dropped.join(", ")}` : ""}.`,
          );
        } else stepOf("personalization").notes.push("Yedek (tek metin sorusu) kurulamıyor: ilanda metin sorusu ya da tasarım listesi yok.");
        return;
      }
      try {
        await ops.setPersonalization(id, multi);
        personalizationMode = "multi";
      } catch (err) {
        const retryable = err instanceof EtsyApiError && err.source === "etsy" && [400, 409, 422].includes(err.status);
        if (!retryable) throw err;
        if (!fallback) throw new SyncError(`Etsy kişiselleştirme sorularını kabul etmedi ve tek metin sorusuna dönüştürülemiyor. ${describeError(err)}`);
        await ops.setPersonalization(id, { personalization_questions: fallback.body });
        personalizationMode = "fallback";
        log.warnings.push(
          `Etsy çoklu kişiselleştirme sorusunu reddetti (${describeError(err)}); tek metin sorusuna düşüldü.${fallback.dropped.length ? ` Atılan sorular: ${fallback.dropped.join(", ")}.` : ""}`,
        );
      }
      log.personalizationMode = personalizationMode;
    });

    // 7) Kategori ozellikleri
    await runStep("properties", async () => {
      const attrs = listing.attributes.filter((a) => a.valueIds.length > 0);
      if (attrs.length === 0) {
        stepOf("properties").skipped = "Gönderilecek kategori özelliği yok.";
        return;
      }
      for (const a of attrs) {
        await ops.setProperty(id, a.propertyId, { value_ids: a.valueIds, values: a.values, ...(a.scaleId ? { scale_id: a.scaleId } : {}) });
      }
    });

    // 7b) Ceviriler (Etsy listing translations): yalnizca uygulamanin kendi ilani (sahiplik kilidi istemcide ayrica uygulanir).
    // Kaynak: elle girilen ceviri (korunur) ya da profil dil sablonu (canli cozulur). Hata verirse uyari yazilir, gonderim basarisiz SAYILMAZ.
    await runStep("translations", async () => {
      const st = stepOf("translations");
      const warn = (m: string) => {
        log.warnings.push(m);
        if (dry) plan.warnings.push(m);
      };
      try {
        const stored = new Map((await getListingTranslations(localId)).map((t) => [t.language, t]));
        const fromProfile = new Map((await generateFromProfile(listing)).map((g) => [g.language, g]));
        const items: { language: (typeof TRANSLATION_TARGETS)[number]; input: TranslationInput; source: "profile" | "manual" }[] = [];
        for (const language of TRANSLATION_TARGETS) {
          const manual = stored.get(language);
          const gen = fromProfile.get(language);
          const source = manual?.source === "manual" ? "manual" : gen ? "profile" : null;
          if (!source) continue;
          if (!isEtsySupportedLanguage(language)) {
            st.notes.push(`"${language}" dili Etsy tarafından desteklenmiyor; bu çeviri Etsy'ye gönderilmez (yerelde saklanır).`);
            continue;
          }
          const input: TranslationInput = source === "manual" && manual ? { title: manual.title, description: manual.description, tags: manual.tags } : { title: gen!.title, description: gen!.description, tags: gen!.tags };
          const problems = validateTranslation(input);
          if (problems.length) {
            warn(`Çeviri (${language}) atlandı: ${problems.join(" ")}`);
            continue;
          }
          items.push({ language, input, source });
        }
        if (items.length === 0) {
          st.skipped ??= "Gönderilecek çeviri yok (profilde dil şablonu ya da elle çeviri tanımlı değil).";
          return;
        }
        for (const it of items) {
          st.notes.push(`Çeviri ${it.language} (${it.source === "manual" ? "elle" : "profil şablonundan"}): PUT; Etsy 404 verirse POST ile oluşturulur.`);
          if (dry) {
            await ops.upsertTranslation(id, it.language, it.input);
            st.alternatives.push(...[req.createListingTranslation(shop, id, it.language, it.input)].map((spec) => ({ read: false, op: spec.op, method: spec.method, path: spec.path, query: spec.query, body: spec.body, note: "PUT 404 verirse" })));
            continue;
          }
          const data = { title: it.input.title, description: it.input.description, tags: JSON.stringify(it.input.tags), source: it.source };
          try {
            await ops.upsertTranslation(id, it.language, it.input);
            await prisma.listingTranslation.upsert({
              where: { listingId_language: { listingId: localId, language: it.language } },
              create: { listingId: localId, language: it.language, ...data, etsySyncedAt: new Date() },
              update: { ...data, etsySyncedAt: new Date() },
            });
          } catch (err) {
            await prisma.listingTranslation
              .upsert({
                where: { listingId_language: { listingId: localId, language: it.language } },
                create: { listingId: localId, language: it.language, ...data },
                update: data,
              })
              .catch(() => undefined);
            warn(`Çeviri (${it.language}) gönderilemedi (ilan yine de gönderildi): ${describeError(err)}`);
          }
        }
      } catch (err) {
        warn(`Çeviriler gönderilemedi (ilan yine de gönderildi): ${describeError(err)}`);
      }
    });

    // 8) Dogrulama (yalniz okuma)
    await runStep("reconcile", async () => {
      if (dry) {
        for (const spec of [req.getListing(id), req.getListingInventory(id), req.getListingImages(id), req.getListingVideos(id), req.getListingPersonalization(id)]) recorder.record(spec, true);
        return;
      }
      const n = Number(id);
      const [remote, inv, imgs, vids, pers] = await Promise.all([
        api.getListing(n),
        api.getListingInventory(n),
        api.getListingImages(n),
        api.getListingVideos(n),
        api.getListingPersonalization(n),
      ]);
      const problems: string[] = [];
      if (remote.state && remote.state !== "draft") problems.push(`İlan taslak değil (durum: ${remote.state}).`);
      const liveProducts = inv.products.filter((p) => !p.is_deleted).length;
      if (resolved.inventory && liveProducts !== resolved.inventory.products.length) problems.push(`Ürün sayısı farklı (beklenen ${resolved.inventory.products.length}, Etsy ${liveProducts}).`);
      if (imgs.length !== finalImageCount) problems.push(`Görsel sayısı farklı (beklenen ${finalImageCount}, Etsy ${imgs.length}).`);
      const expectedVideos = listing.videoDriveFileId ? 1 : 0;
      if (vids.length !== expectedVideos) problems.push(`Video sayısı farklı (beklenen ${expectedVideos}, Etsy ${vids.length}).`);
      const expectedQ = personalizationMode === "multi" ? questions.length : personalizationMode === "fallback" ? 1 : 0;
      if (pers.personalization_questions.length !== expectedQ) problems.push(`Kişiselleştirme sorusu sayısı farklı (beklenen ${expectedQ}, Etsy ${pers.personalization_questions.length}).`);
      if (problems.length) throw new SyncError(problems.join(" "));
    });
  }

  if (dry) {
    try {
      await body();
    } catch (err) {
      plan.ok = false;
      plan.errors.push(err instanceof Error ? err.message : describeError(err));
    }
    // Deneme: kisisellestirme modu ve yedek bilgisi
    plan.personalization.mode = questions.length ? "multi" : "none";
    return plan;
  }

  if (inFlight.has(localId)) throw new SyncError("Bu ilan şu anda Etsy'ye gönderiliyor.");
  inFlight.add(localId);
  try {
    try {
      await body();
    } catch (err) {
      const message = err instanceof PushStepError ? err.message : describeError(err);
      await prisma.listing.update({ where: { id: localId }, data: { syncStatus: "error", syncError: message.slice(0, 600) } }).catch(() => undefined);
      throw err instanceof PushStepError ? new SyncError(message) : err instanceof SyncError ? err : new SyncError(message);
    }
    log.finishedAt = new Date().toISOString();
    log.personalizationMode = personalizationMode;
    await prisma.listing.update({
      where: { id: localId },
      data: { syncStatus: "synced", lastSyncedAt: new Date(), syncError: null, lastPushMode: personalizationMode, pushLog: JSON.stringify(log) },
    });
    plan.personalization.mode = personalizationMode;
    return plan;
  } finally {
    inFlight.delete(localId);
  }
}

/** Gercek gonderim (yazma kilidi/sahiplik RealEtsyApi icinde de uygulanir). */
export function runPush(localId: string, deps: PushDeps): Promise<PushPlan> {
  return drive(localId, deps, false);
}

/** Deneme: Etsy'ye NE GIDECEKTI (yazma yok; yalniz okuma ve Drive/URL meta). */
export function buildPushPlan(localId: string, deps: PushDeps): Promise<PushPlan> {
  return drive(localId, deps, true);
}

