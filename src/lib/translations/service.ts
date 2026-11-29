import "server-only";
import { loadCatalogRegistry } from "@/lib/brand-catalog/tree";
import { parseProfileModels } from "@/lib/brand-catalog/multi-profile";
import { prisma } from "@/lib/db";
import { parseJsonArray, type ListingDTO } from "@/lib/listing-types";
import { getListing } from "@/lib/repositories/listings";
import { resolveListingTexts, type TemplateExtra } from "@/lib/templates/listing-template";
import { TRANSLATION_TARGETS, isTranslationLanguage, type TranslationLanguage, type TranslationSource } from "./languages";
import { resolveTranslationFromProfile, validateTranslation, type TranslationInput } from "./resolve";

export type StoredTranslation = TranslationInput & {
  language: TranslationLanguage;
  source: TranslationSource;
  etsySyncedAt: Date | null;
};

export type ProfileTemplateRow = { language: TranslationLanguage; title: string; description: string; tags: string[] };

/** Sablon kodlari icin SKU/bolum bilgisi (push ile ayni kaynaklar). */
export async function loadTemplateExtra(l: Pick<ListingDTO, "skuId" | "sectionId" | "sku"> & { profileId?: string | null }): Promise<TemplateExtra> {
  const [sku, section, profile] = await Promise.all([
    l.skuId ? prisma.sku.findUnique({ where: { id: l.skuId }, select: { code: true, _count: { select: { designs: true } } } }) : null,
    l.sectionId ? prisma.section.findUnique({ where: { id: l.sectionId }, select: { name: true } }) : null,
    l.profileId ? prisma.listingProfile.findUnique({ where: { id: l.profileId }, select: { catalogStyle: true, catalogModels: true } }) : null,
    loadCatalogRegistry(),
  ]);
  return { skuCode: sku?.code ?? l.sku, sectionName: section?.name ?? null, designCount: sku?._count.designs ?? null, catalogStyle: profile?.catalogStyle ?? null, catalogModels: parseProfileModels(profile?.catalogModels) };
}

export async function getProfileTemplates(profileId: string): Promise<ProfileTemplateRow[]> {
  const rows = await prisma.profileTranslation.findMany({ where: { profileId } });
  return rows
    .filter((r) => isTranslationLanguage(r.language))
    .map((r) => ({ language: r.language as TranslationLanguage, title: r.title ?? "", description: r.description, tags: parseJsonArray(r.tags) }));
}

export async function getListingTranslations(listingId: string): Promise<StoredTranslation[]> {
  const rows = await prisma.listingTranslation.findMany({ where: { listingId } });
  return rows
    .filter((r) => isTranslationLanguage(r.language))
    .map((r) => ({
      language: r.language as TranslationLanguage,
      title: r.title,
      description: r.description,
      tags: parseJsonArray(r.tags),
      source: (r.source === "manual" ? "manual" : "profile") as TranslationSource,
      etsySyncedAt: r.etsySyncedAt,
    }))
    .sort((a, b) => TRANSLATION_TARGETS.indexOf(a.language) - TRANSLATION_TARGETS.indexOf(b.language));
}

export type GeneratedTranslation = TranslationInput & { language: TranslationLanguage; warnings: string[]; titleFromMain: boolean };

/** Profil sablonlarindan (cozulmus, canli) ceviriler; sablonu olmayan/aciklamasi bos diller atlanir. Veritabanina yazmaz. */
export async function generateFromProfile(listing: ListingDTO, languages?: readonly TranslationLanguage[]): Promise<GeneratedTranslation[]> {
  if (!listing.profileId) return [];
  const [templates, extra] = await Promise.all([getProfileTemplates(listing.profileId), loadTemplateExtra(listing)]);
  const main = resolveListingTexts(listing, extra);
  const out: GeneratedTranslation[] = [];
  for (const tpl of templates) {
    if (languages && !languages.includes(tpl.language)) continue;
    if (!tpl.description.trim()) continue;
    const r = resolveTranslationFromProfile({ language: tpl.language, title: tpl.title || null, description: tpl.description, tags: tpl.tags }, listing, main.title, extra);
    out.push({ language: tpl.language, title: r.title, description: r.description, tags: r.tags, warnings: r.warnings, titleFromMain: r.titleFromMain });
  }
  return out;
}

/**
 * Ilanin ceviri satirlarini profil sablonlarindan yazar. Elle girilenler ("manual") `overwriteManual` olmadikca korunur.
 * Yalnizca yerel veritabani; Etsy'ye hicbir sey gonderilmez. Donus: yazilan diller.
 */
export async function regenerateListingTranslations(
  listingId: string,
  opts: { languages?: readonly TranslationLanguage[]; overwriteManual?: boolean } = {},
): Promise<TranslationLanguage[]> {
  const listing = await getListing(listingId);
  if (!listing || listing.origin === "imported") return [];
  const generated = await generateFromProfile(listing, opts.languages);
  const existing = new Map((await getListingTranslations(listingId)).map((t) => [t.language, t]));
  const written: TranslationLanguage[] = [];
  for (const g of generated) {
    const prev = existing.get(g.language);
    if (prev?.source === "manual" && !opts.overwriteManual) continue;
    const data = { title: g.title, description: g.description, tags: JSON.stringify(g.tags), source: "profile", etsySyncedAt: null };
    await prisma.listingTranslation.upsert({
      where: { listingId_language: { listingId, language: g.language } },
      create: { listingId, language: g.language, ...data },
      update: data,
    });
    written.push(g.language);
  }
  return written;
}

/** Elle girilen ceviriyi kaydeder (source = manual). */
export async function saveManualTranslation(listingId: string, language: TranslationLanguage, input: TranslationInput): Promise<{ errors: string[] }> {
  const listing = await prisma.listing.findUnique({ where: { id: listingId }, select: { origin: true } });
  if (!listing || listing.origin === "imported") return { errors: ["Bu ilan mağazadan içe aktarıldı; çeviri eklenemez."] };
  const errors = input.title.trim() || input.description.trim() || input.tags.length ? validateTranslation(input) : [];
  if (errors.length) return { errors };
  const data = { title: input.title.trim(), description: input.description, tags: JSON.stringify(input.tags), source: "manual", etsySyncedAt: null };
  await prisma.listingTranslation.upsert({
    where: { listingId_language: { listingId, language } },
    create: { listingId, language, ...data },
    update: data,
  });
  return { errors: [] };
}

export async function deleteListingTranslation(listingId: string, language: TranslationLanguage): Promise<void> {
  await prisma.listingTranslation.deleteMany({ where: { listingId, language } });
}

export async function saveProfileTemplate(profileId: string, language: TranslationLanguage, input: { title: string; description: string; tags: string[] }): Promise<void> {
  const empty = !input.title.trim() && !input.description.trim() && input.tags.length === 0;
  if (empty) {
    await prisma.profileTranslation.deleteMany({ where: { profileId, language } });
    return;
  }
  const data = { title: input.title.trim() || null, description: input.description, tags: JSON.stringify(input.tags) };
  await prisma.profileTranslation.upsert({
    where: { profileId_language: { profileId, language } },
    create: { profileId, language, ...data },
    update: data,
  });
}
