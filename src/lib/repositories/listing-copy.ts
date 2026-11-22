import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { adaptPersonalizationForDesigns, copiesImages, copyTitle, targetPairConflict } from "@/lib/copy/plan";
import { DEFAULT_LISTING_STATE, DEFAULT_SYNC_STATUS, listingImageThumbUrl, parseJsonArray } from "@/lib/listing-types";
import { parseListingQuestions } from "@/lib/personalization";
import { baseListingSku, pickFreeListingSku } from "@/lib/profiles/listing-sku";
import { appendLibraryTags, parseTagSet } from "@/lib/tags/library";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class ListingCopyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ListingCopyError";
  }
}

export type CopyTargetOptions = {
  skus: { id: string; code: string; sectionId: string; sectionName: string; designCount: number }[];
  profiles: { id: string; name: string; isActive: boolean }[];
  /** Kaynak ilanin SKU / profil kimligi (varsa): onseçim ve "ayni SKU" bilgisi icin */
  source: { skuId: string | null; profileId: string | null };
  /** Zaten ilani olan (skuId|profileId) ciftleri: arayuz bunlari engeller */
  takenPairs: string[];
};

/** Kopyalama penceresi icin hedef secenekleri (tum SKU'lar, profiller, dolu ciftler). Kaynak yoksa null. */
export async function loadCopyTargets(sourceListingId: string): Promise<CopyTargetOptions | null> {
  const src = await prisma.listing.findUnique({ where: { id: sourceListingId }, select: { skuId: true, profileId: true } });
  if (!src) return null;
  const [skus, profiles, pairs] = await Promise.all([
    prisma.sku.findMany({
      orderBy: [{ section: { sortOrder: "asc" } }, { section: { name: "asc" } }, { number: "asc" }],
      select: { id: true, code: true, sectionId: true, section: { select: { name: true } }, _count: { select: { designs: true } } },
    }),
    prisma.listingProfile.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, isActive: true } }),
    prisma.listing.findMany({ where: { skuId: { not: null }, profileId: { not: null } }, select: { skuId: true, profileId: true } }),
  ]);
  return {
    skus: skus.map((s) => ({ id: s.id, code: s.code, sectionId: s.sectionId, sectionName: s.section.name, designCount: s._count.designs })),
    profiles,
    source: { skuId: src.skuId, profileId: src.profileId },
    takenPairs: pairs.map((p) => `${p.skuId}|${p.profileId}`),
  };
}

export type CopyListingResult = { id: string; sku: string; imagesCopied: number; warnings: string[] };

/**
 * Ilani hedef (SKU, profil) icin YENI bir yerel taslak olarak kopyalar (her zaman app ilani; Etsy'ye gonderilmemis,
 * syncStatus local). Bolum/SKU/profil baglari hedeften turetilir; ilan SKU'su `<SKU>-<PROFIL KODU>` kuralina gore
 * benzersiz uretilir. Gorseller yalnizca hedef SKU kaynakla AYNIysa kopyalanir. Hedef cift zaten ilana sahipse reddedilir.
 */
export async function copyListingToTarget(sourceId: string, target: { skuId: string; profileId: string }): Promise<CopyListingResult> {
  const src = await prisma.listing.findUnique({
    where: { id: sourceId },
    include: {
      images: { orderBy: { rank: "asc" } },
      variations: { orderBy: [{ position: "asc" }, { id: "asc" }] },
      skuRef: { select: { code: true, inkTone: true } },
    },
  });
  if (!src) throw new ListingCopyError("İlan bulunamadı.");

  const [sku, profile] = await Promise.all([
    prisma.sku.findUnique({
      where: { id: target.skuId },
      select: { id: true, code: true, sectionId: true, inkTone: true, status: true, section: { select: { tags: true } }, _count: { select: { designs: true } } },
    }),
    prisma.listingProfile.findUnique({ where: { id: target.profileId }, select: { id: true, name: true, tags: true } }),
  ]);
  if (!sku) throw new ListingCopyError("Hedef tasarım (SKU) bulunamadı.");
  if (!profile) throw new ListingCopyError("Hedef profil bulunamadı.");

  const existing = await prisma.listing.findMany({ where: { skuId: sku.id, profileId: profile.id }, select: { skuId: true, profileId: true } });
  const conflict = targetPairConflict({ skuId: sku.id, profileId: profile.id }, existing);
  if (conflict) throw new ListingCopyError(conflict);

  const root = baseListingSku(sku.code, profile.name);
  const clashing = await prisma.listing.findMany({ where: { sku: { startsWith: root } }, select: { sku: true } });
  const listingSku = pickFreeListingSku(root, new Set(clashing.map((c) => c.sku).filter((s): s is string => s != null)));

  const sameSku = copiesImages(src.skuId, sku.id);
  const images = sameSku ? src.images : [];
  const warnings: string[] = [];
  if (!sameSku) warnings.push("Görseller kopyalanmadı (farklı tasarım); mockup oluşturup görselleri ekleyin.");
  if (src.skuRef && src.skuRef.inkTone !== sku.inkTone) {
    warnings.push("Hedef tasarımın mürekkep tonu farklı; renk varyasyonlarını ve fiyat tablosunu kontrol edin.");
  }

  // Etiketler: kaynagin etiketleri korunur, hedef bolum + profil kutuphanesi (13'e kadar) eklenir.
  const tags = appendLibraryTags(parseJsonArray(src.tags), [...parseTagSet(sku.section.tags), ...parseJsonArray(profile.tags)]).tags;
  const personalization = sameSku
    ? src.personalization
    : JSON.stringify(adaptPersonalizationForDesigns(parseListingQuestions(src.personalization), sku._count.designs));

  try {
    const copy = await prisma.listing.create({
      data: {
        etsyListingId: null,
        origin: "app",
        etsyCreatedAt: null,
        title: copyTitle(src.title, src.skuRef?.code ?? null, sku.code, sameSku).slice(0, 140),
        description: src.description,
        price: src.price,
        currencyCode: src.currencyCode,
        quantity: src.quantity,
        sku: listingSku,
        tags: JSON.stringify(tags),
        materials: src.materials,
        taxonomyId: src.taxonomyId,
        whoMade: src.whoMade,
        whenMade: src.whenMade,
        isSupply: src.isSupply,
        isDigital: src.isDigital,
        productionPartnerIds: src.productionPartnerIds,
        shippingProfileId: src.shippingProfileId,
        returnPolicyId: src.returnPolicyId,
        readinessStateId: src.readinessStateId,
        personalization,
        styles: src.styles,
        itemWeight: src.itemWeight,
        itemLength: src.itemLength,
        itemWidth: src.itemWidth,
        itemHeight: src.itemHeight,
        itemWeightUnit: src.itemWeightUnit,
        itemDimensionsUnit: src.itemDimensionsUnit,
        shouldAutoRenew: src.shouldAutoRenew,
        isTaxable: src.isTaxable,
        attributes: src.attributes,
        priceMatrix: src.priceMatrix,
        priceVaryOn: src.priceVaryOn,
        lockedGroups: src.lockedGroups,
        profileId: profile.id,
        skuId: sku.id,
        sectionId: sku.sectionId,
        state: DEFAULT_LISTING_STATE,
        syncStatus: DEFAULT_SYNC_STATUS,
        syncError: null,
        lastSyncedAt: null,
        adsEnabled: false,
        videoDriveFileId: sameSku ? src.videoDriveFileId : null,
        images: {
          create: images.map((img) => {
            // Drive'a bagli gorselin adresi kimligini icerir: kopya kendi kimligini ve adresini alir.
            const newId = img.driveFileId ? randomUUID() : undefined;
            return {
              ...(newId ? { id: newId } : {}),
              url: newId ? listingImageThumbUrl(newId) : img.url,
              etsyImageId: null,
              rank: img.rank,
              altText: img.altText,
              driveFileId: img.driveFileId,
              source: img.source,
              colorValue: img.colorValue,
            };
          }),
        },
        variations: {
          create: src.variations.map((v) => ({
            propertyName: v.propertyName,
            value: v.value,
            price: v.price,
            quantity: v.quantity,
            sku: v.sku,
            isEnabled: v.isEnabled,
            position: v.position,
          })),
        },
      },
      select: { id: true },
    });
    return { id: copy.id, sku: listingSku, imagesCopied: images.length, warnings };
  } catch (err) {
    if (typeof err === "object" && err !== null && (err as { code?: unknown }).code === "P2002") {
      throw new ListingCopyError("Seçilen tasarım ve profil için zaten bir ilan var; her tasarım × profil çiftinin tek ilanı olabilir.");
    }
    throw err;
  }
}
