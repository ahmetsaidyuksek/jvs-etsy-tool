// Kural tabanli SEO puani (0-100). SAF; "server-only" yok. Yapay zeka yok: yalnizca sayilabilir kurallar.
// Bilinmeyen (null) olcutler paydadan cikar: ornegin iceri aktarilan ilanda video/ozellik bilgisi yoktur, puani dusurmez.

export const SEO_TITLE_MAX = 140;
export const SEO_TITLE_IDEAL_MIN = 70;
export const SEO_TAGS_TARGET = 13;
export const SEO_TAG_MAX_LENGTH = 20;
export const SEO_DESCRIPTION_MIN = 300;
export const SEO_IMAGES_MIN = 5;
export const SEO_IMAGES_IDEAL = 10;
/** Bu puanin altindaki uygulama ilanlari gelen kutusunda "SEO" gorevi olur. */
export const SEO_LOW_SCORE = 50;
export const SEO_GOOD_SCORE = 80;

export type SeoInput = {
  /** Sablon kodlari cozulmus baslik/aciklama */
  title: string;
  description: string;
  tags: readonly string[];
  imageCount: number;
  /** null = bilinmiyor (iceri aktarilan ilan) */
  hasVideo: boolean | null;
  /** Kategori ozelligi sayisi; null = bilinmiyor */
  attributeCount: number | null;
  materialCount: number;
  priceCents: number;
  /** SKU (basligin yalniz SKU olup olmadigini anlamak icin) */
  sku?: string | null;
  /** Etsy'nin destekledigi hedef dillerden cevirisi olan / olmasi beklenen sayilar; null = uygulanmaz */
  translations: { present: number; expected: number } | null;
};

export type SeoSuggestionKey =
  | "titlePlaceholder"
  | "titleEmpty"
  | "titleShort"
  | "titleLong"
  | "titleFewWords"
  | "tagsMissing"
  | "tagsFew"
  | "tagsLong"
  | "tagsDuplicate"
  | "tagsNoTitleOverlap"
  | "descriptionEmpty"
  | "descriptionShort"
  | "descriptionOpening"
  | "imagesFew"
  | "imagesMore"
  | "videoMissing"
  | "attributesMissing"
  | "attributesFew"
  | "materialsMissing"
  | "priceMissing"
  | "translationsMissing";

export type SeoSuggestion = {
  key: SeoSuggestionKey;
  vars: Record<string, string | number>;
  /** Kaybedilen puan (siralama icin) */
  lost: number;
};

export type SeoResult = {
  /** 0-100 */
  score: number;
  band: "poor" | "ok" | "good";
  suggestions: SeoSuggestion[];
  /** Olcut bazinda: kazanilan / olasi agirlik */
  parts: { id: string; weight: number; earned: number }[];
};

export const seoBand = (score: number): SeoResult["band"] => (score < SEO_LOW_SCORE ? "poor" : score < SEO_GOOD_SCORE ? "ok" : "good");

const STOPWORDS = new Set([
  "the", "and", "for", "with", "gift", "your", "you", "this", "that", "from", "his", "her", "its", "are", "was",
  "ein", "eine", "und", "fur", "mit", "der", "die", "das", "bir", "ve", "icin",
]);

/** Basliktaki anlamli sozcukler (kucuk harf, >= 3 harf, ortak baglaclar disinda). */
export function titleWords(title: string): string[] {
  const words = title
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return [...new Set(words)];
}

/** Baslik yalnizca SKU/yer tutucu mu ("CHR-0001", SKU'nun kendisi, bos, kod disinda metin yok)? */
export function isPlaceholderTitle(title: string, sku?: string | null): boolean {
  const t = title.trim();
  if (!t) return true;
  if (sku && t.toLowerCase() === sku.trim().toLowerCase()) return true;
  if (/^[A-Za-z]{2,6}-\d{2,6}$/.test(t)) return true;
  // Yalnizca {kod}'lardan ve noktalamadan olusan
  return t.replace(/\{[A-Za-z_]+\}/g, "").replace(/[\s\-_.,:;|/]+/g, "") === "";
}

function ratio(n: number, of: number): number {
  return of <= 0 ? 0 : Math.max(0, Math.min(1, n / of));
}

export function scoreSeo(i: SeoInput): SeoResult {
  const parts: SeoResult["parts"] = [];
  const suggestions: SeoSuggestion[] = [];
  const add = (id: string, weight: number, earnedRatio: number, sug?: { key: SeoSuggestionKey; vars?: Record<string, string | number> }) => {
    const earned = weight * Math.max(0, Math.min(1, earnedRatio));
    parts.push({ id, weight, earned });
    if (sug && earned < weight) suggestions.push({ key: sug.key, vars: sug.vars ?? {}, lost: weight - earned });
  };

  const title = i.title.trim();
  const placeholder = isPlaceholderTitle(title, i.sku);
  const words = title.split(/\s+/).filter(Boolean);

  // Baslik uzunlugu (Etsy en fazla 140)
  const len = title.length;
  if (placeholder) add("titleLength", 15, 0, { key: len === 0 ? "titleEmpty" : "titlePlaceholder" });
  else if (len > SEO_TITLE_MAX) add("titleLength", 15, 0, { key: "titleLong", vars: { max: SEO_TITLE_MAX, len } });
  else if (len >= SEO_TITLE_IDEAL_MIN) add("titleLength", 15, 1);
  else add("titleLength", 15, 0.25 + 0.75 * ratio(len, SEO_TITLE_IDEAL_MIN), { key: "titleShort", vars: { len, ideal: SEO_TITLE_IDEAL_MIN } });
  // Baslik kalitesi: SKU/yer tutucu buyuk ceza; sozcuk sayisi
  if (placeholder) add("titleQuality", 15, 0);
  else if (words.length < 5) add("titleQuality", 15, 0.4 + 0.12 * words.length, { key: "titleFewWords", vars: { words: words.length } });
  else add("titleQuality", 15, 1);

  // Etiketler
  const tags = i.tags.map((t) => t.trim()).filter(Boolean);
  const tagCount = tags.length;
  if (tagCount === 0) add("tagCount", 15, 0, { key: "tagsMissing" });
  else add("tagCount", 15, ratio(tagCount, SEO_TAGS_TARGET), { key: "tagsFew", vars: { count: tagCount, target: SEO_TAGS_TARGET } });
  if (tagCount > 0) {
    const seen = new Set<string>();
    let dup = 0;
    let tooLong = 0;
    for (const t of tags) {
      const k = t.toLowerCase();
      if (seen.has(k)) dup++;
      seen.add(k);
      if (t.length > SEO_TAG_MAX_LENGTH) tooLong++;
    }
    const bad = dup + tooLong;
    add("tagQuality", 10, 1 - bad / tagCount, bad > 0 ? { key: tooLong > 0 ? "tagsLong" : "tagsDuplicate", vars: { count: bad, max: SEO_TAG_MAX_LENGTH } } : undefined);
    // Etiket-baslik ortusmesi: en az 3 etiket baslikla sozcuk paylasmali (alaka)
    const tw = new Set(titleWords(title));
    const overlap = tags.filter((t) => titleWords(t).some((w) => tw.has(w))).length;
    if (placeholder || tw.size === 0) add("tagOverlap", 10, 0);
    else add("tagOverlap", 10, ratio(overlap, 3), { key: "tagsNoTitleOverlap", vars: { count: overlap } });
  } else {
    add("tagQuality", 10, 0);
    add("tagOverlap", 10, 0);
  }

  // Aciklama
  const desc = i.description.trim();
  if (desc.length === 0) add("descriptionLength", 10, 0, { key: "descriptionEmpty" });
  else if (desc.length >= SEO_DESCRIPTION_MIN) add("descriptionLength", 10, 1);
  else add("descriptionLength", 10, 0.2 + 0.8 * ratio(desc.length, SEO_DESCRIPTION_MIN), { key: "descriptionShort", vars: { len: desc.length, min: SEO_DESCRIPTION_MIN } });
  // Ilk 160 karakter: yalnizca sablon kodu/yer tutucu degil, gercek metin
  const opening = desc.slice(0, 160).replace(/\{[A-Za-z_]+\}/g, "").replace(/[\s\-_.,:;|/*#=]+/g, "");
  add("descriptionOpening", 5, opening.length >= 40 ? 1 : ratio(opening.length, 40), desc.length === 0 ? undefined : { key: "descriptionOpening" });

  // Gorseller
  const imgs = i.imageCount;
  if (imgs >= SEO_IMAGES_IDEAL) add("images", 10, 1);
  else if (imgs >= SEO_IMAGES_MIN) add("images", 10, 0.6 + 0.4 * ((imgs - SEO_IMAGES_MIN) / (SEO_IMAGES_IDEAL - SEO_IMAGES_MIN)), { key: "imagesMore", vars: { count: imgs, ideal: SEO_IMAGES_IDEAL } });
  else add("images", 10, 0.6 * ratio(imgs, SEO_IMAGES_MIN), { key: "imagesFew", vars: { count: imgs, min: SEO_IMAGES_MIN } });
  if (i.hasVideo !== null) add("video", 4, i.hasVideo ? 1 : 0, { key: "videoMissing" });

  // Kategori ozellikleri / malzeme / fiyat
  if (i.attributeCount !== null) {
    add(
      "attributes",
      5,
      i.attributeCount >= 3 ? 1 : i.attributeCount >= 1 ? 0.5 : 0,
      i.attributeCount === 0 ? { key: "attributesMissing" } : i.attributeCount < 3 ? { key: "attributesFew", vars: { count: i.attributeCount } } : undefined,
    );
  }
  add("materials", 4, i.materialCount > 0 ? 1 : 0, { key: "materialsMissing" });
  add("price", 2, i.priceCents > 0 ? 1 : 0, { key: "priceMissing" });

  // Ceviriler (yalnizca uygulama ilani; Etsy'nin destekledigi hedef diller)
  if (i.translations && i.translations.expected > 0) {
    add("translations", 5, ratio(i.translations.present, i.translations.expected), {
      key: "translationsMissing",
      vars: { missing: i.translations.expected - i.translations.present },
    });
  }

  const possible = parts.reduce((s, p) => s + p.weight, 0);
  const earned = parts.reduce((s, p) => s + p.earned, 0);
  const score = possible === 0 ? 0 : Math.round((earned / possible) * 100);
  suggestions.sort((a, b) => b.lost - a.lost);
  return { score, band: seoBand(score), suggestions, parts };
}
