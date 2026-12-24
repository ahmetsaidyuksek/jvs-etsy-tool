import "server-only";
import { getBusinessScope } from "@/lib/business-scope";
import { accessiblePath } from "@/lib/auth/policy";
import { prisma } from "@/lib/db";
import { GROUP_LIMIT, MIN_QUERY_LENGTH, matchStatic, rank, type Candidate, type SearchHit } from "./normalize";
import { STATIC_ENTRIES } from "./static";

// Turkce duyarsiz arama icin SQLite LIKE yetersiz (yalniz ASCII); aday kumesi kucuk sutunlarla cekilip JS'te
// normallestirilir. Binlerce satir icin kisa omurlu bellek onbellegi kullanilir (islemler dakikalar icinde bir kez degisir).

type Corpus = {
  skus: Candidate<SearchHit>[];
  listings: Candidate<SearchHit>[];
  sections: Candidate<SearchHit>[];
  profiles: Candidate<SearchHit>[];
};

const TTL_MS = 15_000;
let cache: { key: string; at: number; corpus: Corpus } | null = null;

async function loadCorpus(): Promise<Corpus> {
  const [sections, skus, listings, profiles] = await Promise.all([
    prisma.section.findMany({ select: { id: true, name: true, code: true } }),
    prisma.sku.findMany({
      select: { id: true, code: true, notes: true, sectionId: true, section: { select: { name: true } }, designs: { select: { originalName: true } } },
    }),
    prisma.listing.findMany({ select: { id: true, title: true, sku: true, etsyListingId: true, state: true } }),
    prisma.listingProfile.findMany({ select: { id: true, name: true } }),
  ]);
  return {
    sections: sections.map((s) => ({
      item: { id: `section:${s.id}`, group: "section", title: s.name, subtitle: s.code, href: `/sections/${s.id}` },
      primary: s.name,
      secondary: [s.code],
    })),
    skus: skus.map((s) => ({
      item: { id: `sku:${s.id}`, group: "sku", title: s.code, subtitle: s.section.name, href: `/sections/${s.sectionId}/sku/${s.id}` },
      primary: s.code,
      secondary: [...s.designs.map((d) => d.originalName), s.notes],
    })),
    listings: listings.map((l) => ({
      item: { id: `listing:${l.id}`, group: "listing", title: l.title, subtitle: [l.sku, l.etsyListingId].filter(Boolean).join(" · ") || undefined, href: `/listings/${l.id}` },
      primary: l.title,
      secondary: [l.sku, l.etsyListingId],
    })),
    profiles: profiles.map((p) => ({
      item: { id: `profile:${p.id}`, group: "profile", title: p.name, href: `/profiles/${p.id}` },
      primary: p.name,
    })),
  };
}

export async function searchAll(query: string): Promise<SearchHit[]> {
  const q = query.trim();
  if (q.length < MIN_QUERY_LENGTH) return [];
  const now = Date.now();
  const scope = await getBusinessScope();
  const key = JSON.stringify([scope.workspaceId, scope.shopRecordId, scope.allShops, [...scope.activeIds].sort()]);
  if (!cache || cache.key !== key || now - cache.at > TTL_MS) cache = { key, at: now, corpus: await loadCorpus() };
  const c = cache.corpus;
  return [
    ...matchStatic(q, STATIC_ENTRIES, GROUP_LIMIT),
    ...rank(q, c.sections, GROUP_LIMIT),
    ...rank(q, c.skus, GROUP_LIMIT),
    ...rank(q, c.listings, GROUP_LIMIT),
    ...rank(q, c.profiles, GROUP_LIMIT),
  ].filter(hit => accessiblePath(hit.href.split("?")[0], scope.allShops ? "all" : scope.shopRecordId, false));
}
