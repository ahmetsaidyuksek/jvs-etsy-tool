import { formatList, parseList } from "@/lib/bulk/columns";
import type { TFunction } from "@/lib/i18n/translate";
import { appendLibraryTags } from "@/lib/tags/library";
import type { PatchFn } from "./bulk-edit-dialog";
import { sameValues, type GridRow } from "./types";

export type PatchOutcome = {
  rows: GridRow[];
  /** Degisen satir sayisi */
  changed: number;
  /** "satir: neden" atlama notlari */
  skipped: string[];
};

/**
 * Secili anahtarlardaki satirlara degisiklik uygular. Magazadan iceri aktarilan (salt okunur) satirlar atlanir.
 * Tablo ve liste gorunumu ayni mantigi kullanir.
 */
export function applyPatchToRows(rows: GridRow[], keys: ReadonlySet<string>, patch: PatchFn, t: TFunction): PatchOutcome {
  const skipped: string[] = [];
  let changed = 0;
  const next = rows.map((r) => {
    if (!keys.has(r._key)) return r;
    const name = r.sku || r.title || t("bulk.unnamed");
    if (r._origin === "imported") {
      skipped.push(`${name}: ${t("bulk.skip.imported")}`);
      return r;
    }
    const res = patch(r);
    if ("skip" in res) {
      skipped.push(`${name}: ${res.skip}`);
      return r;
    }
    const merged = { ...r, ...res } as GridRow;
    if (sameValues(r, merged)) return r;
    changed++;
    return { ...merged, _status: r._status === "clean" ? ("modified" as const) : r._status, _saveError: null };
  });
  return { rows: next, changed, skipped };
}

/** "Etiket kutuphanesini uygula (ekle)": bolum + profil etiketlerini 13'e kadar ekler. */
export function libraryTagsPatch(tagsById: Record<string, string[]>, t: TFunction): PatchFn {
  return (row) => {
    if (!row._id) return { skip: t("bulk.skip.unsaved") };
    const lib = tagsById[row._id] ?? [];
    if (lib.length === 0) return { skip: t("bulk.skip.libraryEmpty") };
    const r = appendLibraryTags(parseList(row.tags), lib);
    if (r.added.length === 0) return { skip: r.skippedForLimit > 0 ? t("bulk.skip.tagLimitFull") : t("bulk.skip.libraryAlready") };
    return { tags: formatList(r.tags) };
  };
}

/** Atlama bildirimi icin kisa ozet metni. */
export function skippedSummary(skipped: string[]): string {
  return skipped.slice(0, 5).join(" | ") + (skipped.length > 5 ? ` … +${skipped.length - 5}` : "");
}
