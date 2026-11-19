import "server-only";
import { prisma } from "@/lib/db";
import { normalizeTag } from "@/lib/etsy/limits";
import { mergeLibraryTags, parseTagSet, validateTagSet } from "./library";

/** Kullaniciya gosterilebilecek Turkce hata. */
export class TagLibraryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TagLibraryError";
  }
}

/** Ilanlarin bolum + profil kutuphane etiketleri (bolum once, tekrarsiz, en fazla 13). Bolumu/profili olmayan ilan bos doner. */
export async function libraryTagsForListings(ids: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (ids.length === 0) return out;
  const listings = await prisma.listing.findMany({ where: { id: { in: [...ids] } }, select: { id: true, sectionId: true, profileId: true } });
  const sectionIds = [...new Set(listings.map((l) => l.sectionId).filter((x): x is string => x != null))];
  const profileIds = [...new Set(listings.map((l) => l.profileId).filter((x): x is string => x != null))];
  const [sections, profiles] = await Promise.all([
    sectionIds.length ? prisma.section.findMany({ where: { id: { in: sectionIds } }, select: { id: true, tags: true } }) : [],
    profileIds.length ? prisma.listingProfile.findMany({ where: { id: { in: profileIds } }, select: { id: true, tags: true } }) : [],
  ]);
  const sectionTags = new Map(sections.map((s) => [s.id, parseTagSet(s.tags)]));
  const profileTags = new Map(profiles.map((p) => [p.id, parseTagSet(p.tags)]));
  for (const l of listings) {
    out.set(l.id, mergeLibraryTags(l.sectionId ? (sectionTags.get(l.sectionId) ?? []) : [], l.profileId ? (profileTags.get(l.profileId) ?? []) : []));
  }
  return out;
}

/** Bolumun etiket setini kaydeder (Etsy kurallari: <= 13, her biri <= 20 karakter, benzersiz). Bolum yoksa false. */
export async function setSectionTags(sectionId: string, raw: readonly string[]): Promise<boolean> {
  const tags = raw.map(normalizeTag);
  const problem = validateTagSet(tags);
  if (problem) throw new TagLibraryError(problem);
  const res = await prisma.section.updateMany({ where: { id: sectionId }, data: { tags: JSON.stringify(tags) } });
  return res.count > 0;
}
