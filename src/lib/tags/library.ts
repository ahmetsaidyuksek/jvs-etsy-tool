// Etiket kutuphanesi: bolum ve profil etiket setleri. Saf ve istemci-guvenli ("server-only" yok).
import { TAGS_MAX, normalizeTag, validateTag, validateTags } from "@/lib/etsy/limits";

/** Ham listeyi temizler: kucuk harf + kirp, gecersizleri (Etsy kurali) ve tekrarlari (buyuk/kucuk harfsiz) atar. En fazla `max`. */
export function cleanTagSet(raw: readonly string[], max: number = TAGS_MAX): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (typeof r !== "string") continue;
    const t = normalizeTag(r);
    if (!t || validateTag(t) != null || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Yeni taslak ilanin etiketleri: bolum etiketleri ONCE, sonra profil etiketleri; buyuk/kucuk harfsiz tekrarsiz,
 * en fazla 13.
 */
export function mergeLibraryTags(sectionTags: readonly string[], profileTags: readonly string[], max: number = TAGS_MAX): string[] {
  return cleanTagSet([...sectionTags, ...profileTags], max);
}

export type AppendResult = { tags: string[]; added: string[]; skippedForLimit: number };

/**
 * Mevcut etiketlere kutuphane etiketlerini EKLER (mevcutlar ve sirasi aynen korunur; tekrarlar buyuk/kucuk harfsiz atlanir),
 * toplam `max`'i asmaz.
 */
export function appendLibraryTags(existing: readonly string[], library: readonly string[], max: number = TAGS_MAX): AppendResult {
  const tags = [...existing];
  const seen = new Set(existing.map((t) => t.trim().toLowerCase()));
  const added: string[] = [];
  let skippedForLimit = 0;
  for (const t of cleanTagSet(library, Number.MAX_SAFE_INTEGER)) {
    if (seen.has(t)) continue;
    if (tags.length >= max) {
      skippedForLimit++;
      continue;
    }
    seen.add(t);
    tags.push(t);
    added.push(t);
  }
  return { tags, added, skippedForLimit };
}

/** Kaydetmeden once bir etiket setini dogrular (Turkce hata ya da null). */
export function validateTagSet(raw: readonly string[]): string | null {
  return validateTags(raw);
}

/** DB'deki JSON metinden etiket seti (bozuksa bos). */
export function parseTagSet(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
