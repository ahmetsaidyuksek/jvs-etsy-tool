// Otomatik baslik/etiket (sunucu): bolum adi -> Nis bulucu (Etsy herkese acik aramasi, YALNIZCA okuma, 6 saat onbellek)
// -> rakip etiketleri ve baslik ifadeleri + etiket kutuphanesi. Yalnizca uygulamanin taslak ilanlari; Etsy'ye yazilmaz.
import "server-only";
import { loadCatalogRegistry } from "@/lib/brand-catalog/tree";
import { prisma } from "@/lib/db";
import { findStyle } from "@/lib/brand-catalog/catalog";
import { searchNiche } from "@/lib/niche/service";
import { isPlaceholderTitle } from "@/lib/seo/score";
import { libraryTagsForListings } from "@/lib/tags/service";
import { parseJsonArray } from "@/lib/listing-types";
import { buildAutoTags, buildAutoTitle, productWord, sectionKeyword } from "./auto-copy-core";

export type AutoCopyItem = { id: string; title: string; tags: string[]; keyword: string; source: "etsy" | "library" };
export type AutoCopyResult = { items: AutoCopyItem[]; etsyError: string | null };

/** Her ilan icin onerilen baslik ve etiketler. `onlyPlaceholder`: dolu basliklar korunur (yalnizca etiket tamamlanir). */
export async function suggestTitleTags(ids: readonly string[], opts: { onlyPlaceholder?: boolean } = {}): Promise<AutoCopyResult> {
  const rows = await prisma.listing.findMany({
    where: { id: { in: [...ids] }, origin: "app" },
    select: {
      id: true,
      title: true,
      tags: true,
      sku: true,
      section: { select: { name: true } },
      profile: { select: { name: true, catalogStyle: true } },
    },
  });
  await loadCatalogRegistry();
  const library = await libraryTagsForListings(rows.map((r) => r.id));

  // Bolum basina tek arama (onbellekli): en fazla 3 GET / bolum
  const keywords = new Map<string, { tags: string[]; phrases: string[] } | null>();
  let etsyError: string | null = null;
  for (const r of rows) {
    const kw = sectionKeyword(r.section?.name ?? "");
    if (!kw || keywords.has(kw)) continue;
    try {
      const res = await searchNiche(kw, { appendShirt: true });
      keywords.set(kw, {
        tags: res.metrics.tags.filter((t) => t.share >= 0.04).map((t) => t.tag),
        phrases: res.metrics.titleTerms.map((t) => t.term),
      });
    } catch (err) {
      keywords.set(kw, null);
      etsyError ??= err instanceof Error ? err.message : "etsy";
    }
  }

  const items: AutoCopyItem[] = rows.map((r) => {
    const kw = sectionKeyword(r.section?.name ?? "");
    const style = findStyle(r.profile?.catalogStyle);
    const product = productWord(style?.garmentType, r.profile?.name);
    const found = keywords.get(kw) ?? null;
    const existing = parseJsonArray(r.tags);
    const keepTitle = opts.onlyPlaceholder && !isPlaceholderTitle(r.title, r.sku);
    return {
      id: r.id,
      keyword: kw,
      source: found ? "etsy" : "library",
      title: keepTitle ? r.title : buildAutoTitle({ keyword: kw, product, phrases: found?.phrases ?? [] }),
      tags: buildAutoTags({ existing, library: library.get(r.id) ?? [], keyword: kw, product, competitor: found?.tags ?? [] }),
    };
  });
  return { items, etsyError };
}
