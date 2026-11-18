import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { prisma } from "@/lib/db";
import { getEtsy, EtsyApiError } from "@/lib/etsy";
import type { EtsyApi } from "@/lib/etsy/client";
import type {
  CreateDraftListingInput,
  EtsyListingState,
  EtsyShopListing,
  UpdateInventoryInput,
} from "@/lib/etsy/types";
import { fromCents, priceMatrixKey, type ListingDTO, type ListingVariationDTO } from "@/lib/listing-types";
import { toEtsyQuestions, toLegacyPersonalization } from "@/lib/personalization";
import { getListing, recordEtsyListingCreated } from "@/lib/repositories/listings";
import { getListingDefaults } from "@/lib/settings";
import { ETSY_WRITES_DISABLED_MESSAGE, ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";
import { EtsyOwnershipError, IMPORTED_LISTING_MESSAGE } from "@/lib/etsy/ownership-core";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class SyncError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyncError";
  }
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_ETSY_IMAGES = 10;
// Etsy'de ozel (custom) varyasyon ozellikleri icin kullanilan sabit ozellik kimlikleri.
const CUSTOM_PROPERTY_IDS = [513, 514] as const;

function toEtsyId(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

function describeError(err: unknown): string {
  if (err instanceof SyncError || err instanceof EtsyOwnershipError) return err.message;
  if (err instanceof EtsyApiError) return `Etsy hatası (${err.status}): ${err.message}`.slice(0, 300);
  if (err instanceof Error) return `Beklenmeyen hata: ${err.message}`.slice(0, 300);
  return "Bilinmeyen hata";
}

// --- Gorsel indirme (SSRF korumali) ------------------------------------------

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  const l = ip.toLowerCase();
  if (l.startsWith("::ffff:")) return isPrivateAddress(l.slice(7));
  return l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80");
}

async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SyncError("Görsel adresi geçersiz.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new SyncError("Görsel adresi yalnızca http/https olabilir.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
  if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) {
    throw new SyncError("Görsel adresine erişilemiyor (özel veya çözümlenemeyen adres).");
  }
  return url;
}

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
};

async function downloadImage(rawUrl: string, rank: number) {
  let url = await assertPublicUrl(rawUrl);
  let res: Response | undefined;
  for (let hop = 0; hop < 4; hop++) {
    res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000), cache: "no-store" });
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      url = await assertPublicUrl(new URL(loc, url).toString());
      continue;
    }
    break;
  }
  if (!res || !res.ok) throw new SyncError(`Görsel indirilemedi (HTTP ${res?.status ?? "?"}).`);

  const contentType = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!contentType.startsWith("image/")) throw new SyncError("Adres bir görsel döndürmedi (image/* bekleniyor).");
  const declared = Number(res.headers.get("content-length"));
  if (declared > MAX_IMAGE_BYTES) throw new SyncError("Görsel 10MB sınırını aşıyor.");

  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body?.getReader();
  if (!reader) throw new SyncError("Görsel gövdesi okunamadı.");
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_IMAGE_BYTES) {
      await reader.cancel();
      throw new SyncError("Görsel 10MB sınırını aşıyor.");
    }
    chunks.push(value);
  }
  const ext = EXT_BY_TYPE[contentType] ?? "jpg";
  return { data: Buffer.concat(chunks), contentType, filename: `image-${rank}.${ext}` };
}

// --- Dogrulama ve yuk olusturma ----------------------------------------------

export async function buildPayload(
  l: ListingDTO,
  opts: { legacyPersonalization?: boolean } = {},
): Promise<CreateDraftListingInput> {
  const d = await getListingDefaults();

  if (!l.title.trim()) throw new SyncError("Başlık boş olamaz.");
  if (l.title.length > 140) throw new SyncError("Başlık en fazla 140 karakter olabilir.");
  if (!l.description.trim()) throw new SyncError("Açıklama boş olamaz.");
  if (!(l.price > 0)) throw new SyncError("Fiyat sıfırdan büyük olmalı.");

  const taxonomyId = l.taxonomyId ?? d.taxonomyId;
  if (!taxonomyId) {
    throw new SyncError("Kategori (taxonomy) seçilmemiş. Ayarlar sayfasından varsayılan bir kategori seçin.");
  }

  const payload: CreateDraftListingInput = {
    title: l.title,
    description: l.description,
    price: fromCents(l.price),
    quantity: l.quantity,
    who_made: l.whoMade ?? d.whoMade,
    when_made: l.whenMade ?? d.whenMade,
    taxonomy_id: taxonomyId,
    tags: l.tags,
    materials: l.materials,
    is_supply: l.isSupply,
    type: l.isDigital ? "download" : "physical",
  };

  if (!l.isDigital) {
    const shipping = toEtsyId(l.shippingProfileId ?? d.shippingProfileId);
    if (!shipping) {
      throw new SyncError("Kargo profili seçilmemiş. Ayarlar sayfasından varsayılan bir kargo profili seçin.");
    }
    const returnPolicy = toEtsyId(l.returnPolicyId ?? d.returnPolicyId);
    if (!returnPolicy) {
      throw new SyncError("İade politikası seçilmemiş. Ayarlar sayfasından varsayılan bir iade politikası seçin.");
    }
    const readiness = toEtsyId(l.readinessStateId ?? d.readinessStateId);
    if (!readiness) {
      throw new SyncError("Hazırlık süresi (processing profile) seçilmemiş. Ayarlar sayfasından birini seçin.");
    }
    payload.shipping_profile_id = shipping;
    payload.return_policy_id = returnPolicy;
    payload.readiness_state_id = readiness;
  }

  const partners = (l.productionPartnerIds.length ? l.productionPartnerIds : d.productionPartnerIds)
    .map(toEtsyId)
    .filter((n): n is number => n !== undefined);
  if (partners.length) payload.production_partner_ids = partners;
  if (l.sku) payload.sku = [l.sku];

  if (l.styles.length > 0) payload.styles = l.styles;
  if (l.itemWeight != null && l.itemWeightUnit) {
    payload.item_weight = l.itemWeight;
    payload.item_weight_unit = l.itemWeightUnit;
  }
  if (l.itemDimensionsUnit && (l.itemLength != null || l.itemWidth != null || l.itemHeight != null)) {
    if (l.itemLength != null) payload.item_length = l.itemLength;
    if (l.itemWidth != null) payload.item_width = l.itemWidth;
    if (l.itemHeight != null) payload.item_height = l.itemHeight;
    payload.item_dimensions_unit = l.itemDimensionsUnit;
  }
  if (l.shouldAutoRenew != null) payload.should_auto_renew = l.shouldAutoRenew;
  if (l.isTaxable != null) payload.is_taxable = l.isTaxable;

  // Kisisellestirme: Etsy sorulari ayri uc noktayla (updateListingPersonalization) gonderilir.
  // Eski tek-alanli esleme yalnizca acikca istenirse eklenir (alanlar Etsy'de kullanimdan kalkti).
  if (opts.legacyPersonalization) {
    const legacy = toLegacyPersonalization(l.personalization);
    if (legacy) Object.assign(payload, legacy);
  }

  if (l.variations.length > 0) {
    const names = new Set(l.variations.map((v) => v.propertyName));
    if (names.size > CUSTOM_PROPERTY_IDS.length) {
      throw new SyncError("Etsy en fazla 2 varyasyon özelliğini (ör. Beden, Renk) destekler.");
    }
  }
  return payload;
}

export function buildInventory(l: ListingDTO): UpdateInventoryInput {
  const groups = new Map<string, ListingVariationDTO[]>();
  for (const v of l.variations) {
    const arr = groups.get(v.propertyName) ?? [];
    arr.push(v);
    groups.set(v.propertyName, arr);
  }
  const props = [...groups.entries()].map(([name, values], i) => ({ name, values, id: CUSTOM_PROPERTY_IDS[i] }));

  // Kartezyen carpim: her deger kombinasyonu icin bir urun
  let combos: ListingVariationDTO[][] = [[]];
  for (const p of props) combos = combos.flatMap((c) => p.values.map((v) => [...c, v]));

  // Fiyat: beden x renk matrisi > varyasyon degeri fiyati > ilan fiyati
  const matrix = new Map(l.priceMatrix.map((m) => [priceMatrixKey(m.keys), m.priceCents]));
  const priceOf = (combo: ListingVariationDTO[]): number => {
    const fromMatrix = matrix.get(priceMatrixKey(combo.map((v) => v.value)));
    return fromMatrix ?? combo.map((v) => v.price).find((p) => p != null) ?? l.price;
  };
  const comboPrices = combos.map(priceOf);
  // Bir ozellik fiyati degistirir mi: yalnizca o ozellik farkli olan iki urunun fiyati farkliysa.
  // Iki ozellik birlikte belirliyorsa (ornegin beden VE renk) ikisinin kimligi de listelenir.
  const priceOn = props
    .filter((_, pi) =>
      combos.some((a, ai) =>
        combos.some(
          (b, bi) =>
            ai < bi &&
            a.every((v, k) => (k === pi ? v.value !== b[k].value : v.value === b[k].value)) &&
            comboPrices[ai] !== comboPrices[bi],
        ),
      ),
    )
    .map((p) => p.id);
  const qtyOn = props.filter((p) => p.values.some((v) => v.quantity != null)).map((p) => p.id);
  const skuOn = props.filter((p) => p.values.some((v) => v.sku)).map((p) => p.id);

  const products = combos.map((combo, ci) => {
    const priceCents = comboPrices[ci];
    const qty = combo.map((v) => v.quantity).find((q) => q != null) ?? l.quantity;
    const sku = combo.map((v) => v.sku).find(Boolean) ?? l.sku ?? "";
    return {
      sku,
      property_values: combo.map((v, i) => ({
        property_id: props[i].id,
        property_name: props[i].name,
        value_ids: [] as number[], // TODO(verify): ozel (custom) ozelliklerde value_ids bos dizi mi olmali
        values: [v.value],
      })),
      offerings: [
        { price: fromCents(priceCents), quantity: qty, is_enabled: combo.every((v) => v.isEnabled) },
      ],
    };
  });

  return {
    products,
    price_on_property: priceOn,
    quantity_on_property: qtyOn,
    sku_on_property: skuOn,
  };
}

async function setSyncError(id: string, message: string) {
  await prisma.listing.update({ where: { id }, data: { syncStatus: "error", syncError: message } }).catch(() => {});
}

// --- Disa acik fonksiyonlar --------------------------------------------------

/**
 * Magazadan iceri aktarilan ilana Etsy'de yazma/silme KALICI olarak yasaktir. Hicbir yerel degisiklik yapmadan,
 * Etsy istemcisine hic ulasmadan reddeder (istemci katmaninda ayrica ikinci bir sahiplik kilidi vardir).
 */
async function assertNotImported(localId: string): Promise<void> {
  const row = await prisma.listing.findUnique({ where: { id: localId }, select: { origin: true } });
  if (row?.origin === "imported") throw new SyncError(IMPORTED_LISTING_MESSAGE);
}

export async function pushListingToEtsy(localId: string): Promise<void> {
  // Iceri aktarilan ilanlar: yerel kaydin durumunu da degistirmeden hemen reddet.
  await assertNotImported(localId);
  // Salt-okunur kilit: yerel kaydin durumunu da degistirmeden hemen reddet.
  if (!ETSY_WRITES_ENABLED) throw new SyncError(ETSY_WRITES_DISABLED_MESSAGE);
  try {
    const listing = await getListing(localId);
    if (!listing) throw new SyncError("İlan bulunamadı.");
    const payload = await buildPayload(listing);
    const api = await getEtsy();

    let remote: EtsyShopListing;
    let etsyId = toEtsyId(listing.etsyListingId);
    if (!etsyId) {
      remote = await api.createDraftListing(payload);
      etsyId = remote.listing_id;
      // Sonraki adimlar basarisiz olsa da tekrarda kopya olusmasin
      await recordEtsyListingCreated(localId, etsyId);
    } else {
      remote = await api.updateListing(etsyId, payload);
    }

    if (listing.variations.length > 0) {
      await api.updateListingInventory(etsyId, buildInventory(listing));
    }

    // Kisisellestirme (tum sorular tek istekte; mevcut olanin yerine gecer) ve kategori ozellikleri
    if (listing.personalization.length > 0) {
      await api.updateListingPersonalization(etsyId, {
        personalization_questions: toEtsyQuestions(listing.personalization),
      });
    }
    for (const attr of listing.attributes) {
      if (attr.valueIds.length === 0) continue;
      await api.updateListingProperty(etsyId, attr.propertyId, {
        value_ids: attr.valueIds,
        values: attr.values,
        ...(attr.scaleId ? { scale_id: attr.scaleId } : {}),
      });
    }

    await uploadMissingImages(api, listing, etsyId);

    // Yerel durum Etsy'dekinden farkliysa (taslak/aktif/pasif) uygula
    const target = listing.state;
    if ((target === "active" || target === "inactive" || target === "draft") && remote.state !== target) {
      await api.updateListing(etsyId, { state: target });
    }

    await prisma.listing.update({
      where: { id: localId },
      data: { syncStatus: "synced", lastSyncedAt: new Date(), syncError: null },
    });
  } catch (err) {
    const message = describeError(err);
    await setSyncError(localId, message);
    throw err instanceof SyncError ? err : new SyncError(message);
  }
}

async function uploadMissingImages(api: EtsyApi, listing: ListingDTO, etsyId: number) {
  const already = listing.images.filter((i) => i.etsyImageId).length;
  const pending = listing.images.filter((i) => !i.etsyImageId);
  if (already + pending.length > MAX_ETSY_IMAGES) {
    throw new SyncError(`Etsy en fazla ${MAX_ETSY_IMAGES} görsele izin verir.`);
  }
  for (const img of pending) {
    let file;
    try {
      file = await downloadImage(img.url, img.rank);
    } catch (err) {
      const reason = err instanceof SyncError ? err.message : "indirme hatası";
      throw new SyncError(`Görsel ${img.rank} yüklenemedi: ${reason}`);
    }
    const uploaded = await api.uploadListingImage(etsyId, {
      data: file.data,
      filename: file.filename,
      contentType: file.contentType,
      rank: img.rank,
      altText: img.altText ?? undefined,
    });
    await prisma.listingImage.update({
      where: { id: img.id },
      data: { etsyImageId: String(uploaded.listing_image_id) },
    });
  }
}

export async function deleteListingOnEtsy(localId: string): Promise<void> {
  await assertNotImported(localId);
  if (!ETSY_WRITES_ENABLED) throw new SyncError(ETSY_WRITES_DISABLED_MESSAGE);
  const listing = await prisma.listing.findUnique({ where: { id: localId } });
  if (!listing) throw new SyncError("İlan bulunamadı.");
  const etsyId = toEtsyId(listing.etsyListingId);
  if (!etsyId) throw new SyncError("Bu ilan Etsy'ye gönderilmemiş.");
  try {
    const api = await getEtsy();
    try {
      await api.deleteListing(etsyId);
    } catch (err) {
      if (!(err instanceof EtsyApiError && err.status === 404)) throw err;
    }
  } catch (err) {
    throw err instanceof SyncError ? err : new SyncError(describeError(err));
  }
  await prisma.$transaction([
    prisma.listingImage.updateMany({ where: { listingId: localId }, data: { etsyImageId: null } }),
    prisma.listing.update({
      where: { id: localId },
      data: { etsyListingId: null, etsyCreatedAt: null, syncStatus: "local", syncError: null, lastSyncedAt: null, state: "draft" },
    }),
  ]);
}

const LOCAL_STATES = new Set(["draft", "active", "inactive", "sold_out", "expired"]);

export async function importListingsFromEtsy(opts: {
  states: EtsyListingState[];
}): Promise<{ created: number; updated: number }> {
  const api = await getEtsy();
  let created = 0;
  let updated = 0;

  for (const state of opts.states) {
    const limit = 100;
    for (let offset = 0; ; offset += limit) {
      const page = await api.getShopListings({ state, limit, offset });
      for (const r of page.results) {
        const existed = await upsertFromEtsy(r);
        if (existed) updated++;
        else created++;
      }
      if (page.results.length < limit || offset + limit >= page.count) break;
    }
  }
  return { created, updated };
}

/** @returns true ise kayit zaten vardi (guncellendi) */
export async function upsertFromEtsy(r: EtsyShopListing): Promise<boolean> {
  const etsyListingId = String(r.listing_id);
  const data = {
    title: r.title,
    description: r.description || "-",
    price: Math.round((r.price.amount / r.price.divisor) * 100),
    currencyCode: r.price.currency_code,
    quantity: r.quantity,
    sku: r.skus?.[0] ?? null,
    tags: JSON.stringify(r.tags ?? []),
    materials: JSON.stringify(r.materials ?? []),
    origin: "imported" as const,
    state: LOCAL_STATES.has(r.state) ? r.state : "inactive",
    taxonomyId: r.taxonomy_id ?? null,
    whoMade: r.who_made,
    whenMade: r.when_made,
    isSupply: r.is_supply,
    isDigital: r.type === "download",
    productionPartnerIds: JSON.stringify((r.production_partner_ids ?? []).map(String)),
    shippingProfileId: r.shipping_profile_id ? String(r.shipping_profile_id) : null,
    returnPolicyId: r.return_policy_id ? String(r.return_policy_id) : null,
    syncStatus: "synced",
    syncError: null,
    lastSyncedAt: new Date(),
  };
  const images = [...(r.images ?? [])]
    .sort((a, b) => a.rank - b.rank)
    .map((i) => ({
      url: i.url_fullxfull || i.url_570xN,
      etsyImageId: String(i.listing_image_id),
      rank: i.rank,
      altText: i.alt_text ?? null,
    }));

  const existing = await prisma.listing.findUnique({
    where: { etsyListingId },
    select: { id: true, origin: true, etsyCreatedAt: true },
  });
  if (existing) {
    // Uygulamanin kendi olusturdugu ilan (etsyCreatedAt dolu) tekrar okunsa bile "app" kalir; digerleri "imported" olur.
    const appCreated = existing.origin === "app" && existing.etsyCreatedAt !== null;
    await prisma.$transaction([
      prisma.listingImage.deleteMany({ where: { listingId: existing.id } }),
      prisma.listing.update({
        where: { id: existing.id },
        data: { ...data, ...(appCreated ? { origin: "app" as const } : {}), images: { create: images } },
      }),
    ]);
    return true;
  }
  await prisma.listing.create({ data: { ...data, etsyListingId, images: { create: images } } });
  return false;
}
