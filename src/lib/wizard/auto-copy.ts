// Local title/tag suggestions from the section name and saved tag library. No Etsy request.
import "server-only";
import { loadCatalogRegistry } from "@/lib/brand-catalog/tree";
import { prisma } from "@/lib/db";
import { findStyle } from "@/lib/brand-catalog/catalog";
import { isPlaceholderTitle } from "@/lib/seo/score";
import { libraryTagsForListings } from "@/lib/tags/service";
import { parseJsonArray } from "@/lib/listing-types";
import { buildAutoTags, buildAutoTitle, productWord, sectionKeyword } from "./auto-copy-core";

export type AutoCopyItem = { id: string; title: string; tags: string[]; keyword: string };
export type AutoCopyResult = { items: AutoCopyItem[] };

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

  // No network calls are needed for local suggestions.
  const items: AutoCopyItem[] = rows.map((r) => {
    const kw = sectionKeyword(r.section?.name ?? "");
    const style = findStyle(r.profile?.catalogStyle);
    const product = productWord(style?.garmentType, r.profile?.name);
    const existing = parseJsonArray(r.tags);
    const keepTitle = opts.onlyPlaceholder && !isPlaceholderTitle(r.title, r.sku);
    return {
      id: r.id,
      keyword: kw,
      title: keepTitle ? r.title : buildAutoTitle({ keyword: kw, product }),
      tags: buildAutoTags({ existing, library: library.get(r.id) ?? [], keyword: kw, product }),
    };
  });
  return { items };
}
