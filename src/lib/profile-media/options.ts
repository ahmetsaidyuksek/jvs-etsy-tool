// Bos mockup secenekleri (Cinsiyet / Tasarim yeri / Gorunum; Ayarlar'da duzenlenir): SAF dogrulama, istemci ve sunucu ortak.
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";
import type { DesignRole } from "@/lib/design-roles";

export const MOCKUP_OPTION_KINDS = ["garmentTypes", "genders", "placements", "views", "categories", "themes"] as const;
export type MockupOptionKind = (typeof MOCKUP_OPTION_KINDS)[number];
export type MockupOptionLists = Record<MockupOptionKind, string[]>;

export const MOCKUP_OPTION_LABELS: Record<MockupOptionKind, string> = {
  garmentTypes: "T-shirt type",
  genders: "Gender",
  placements: "Design placement",
  views: "Style",
  categories: "Category",
  themes: "Theme",
};
export const MOCKUP_OPTION_KEYS: Record<MockupOptionKind, string> = {
  garmentTypes: "mockup_garment_types",
  genders: "mockup_genders",
  placements: "mockup_placements",
  views: "mockup_views",
  categories: "mockup_categories",
  themes: "mockup_themes",
};
export const DEFAULT_MOCKUP_OPTIONS: Record<MockupOptionKind, readonly string[]> = {
  garmentTypes: ["Short Sleeve", "Long Sleeve", "Sweatshirt", "Hoodie", "Tank Top", "Youth Short Sleeve"],
  genders: ["Woman", "Man", "Unisex", "Boys", "Girls"],
  placements: ["Front", "Back", "Pocket", "Right shoulder", "Left Shoulder", "Right Sleeve Inner", "Right Sleeve Outer", "Left Sleeve Inner", "Left Sleeve Outer", "Collar"],
  views: ["Front", "Back", "Side", "Model", "Flat Lay", "Folded", "Hanging", "Detail"],
  categories: ["One person", "Family", "Couple", "Bridesmaids", "Group", "Crew", "Mother & child", "Father & child", "Friends"],
  themes: ["Christmas", "Thanksgiving", "Halloween", "Valentine's Day", "Mother's Day", "Father's Day", "Easter", "4th of July", "St. Patrick's Day", "Birthday", "Wedding", "Bachelorette", "Family Reunion", "Back to School", "Graduation"],
};
/** Onceki surumlerin varsayilanlari: kayitli liste TAM OLARAK bunlardan biriyse yeni varsayilan sayilir (ozellestirilmis listeler korunur). */
export const LEGACY_DEFAULT_MOCKUP_OPTIONS: Partial<Record<MockupOptionKind, readonly (readonly string[])[]>> = {
  genders: [["Kadın", "Erkek", "Unisex", "Erkek Çocuk", "Kız Çocuk"], ["Kadın", "Erkek", "Unisex", "Çocuk"]],
  placements: [["Ön", "Arka", "Cep", "Sağ Omuz", "Sol Omuz", "Sağ Kol İç", "Sağ Kol Dış", "Sol Kol İç", "Sol Kol Dış", "Yaka"], ["Ön", "Arka", "Sağ Kol", "Sol Kol", "Yaka"]],
  views: [["Ön", "Arka", "Yan", "Model", "Flat Lay", "Katlı", "Askıda", "Detay"]],
  categories: [["Tek kişi", "Aile", "Çift", "Bridesmaids", "Grup", "Crew", "Anne & Çocuk", "Baba & Çocuk", "Arkadaşlar"]],
};
export const defaultMockupOptionLists = (): MockupOptionLists => ({
  garmentTypes: [...DEFAULT_MOCKUP_OPTIONS.garmentTypes],
  genders: [...DEFAULT_MOCKUP_OPTIONS.genders],
  placements: [...DEFAULT_MOCKUP_OPTIONS.placements],
  views: [...DEFAULT_MOCKUP_OPTIONS.views],
  categories: [...DEFAULT_MOCKUP_OPTIONS.categories],
  themes: [...DEFAULT_MOCKUP_OPTIONS.themes],
});

export const MAX_OPTION_LENGTH = 40;
export const MAX_OPTIONS = 60;
const INVALID_CHARS = /[\\/:*?"<>|\u0000-\u001f]/;

/** Tek secenek hatasi ya da null. */
export function optionError(v: string, t: TFunction = DEFAULT_T): string | null {
  const s = v.trim();
  if (!s) return t("opt.empty");
  if (s.length > MAX_OPTION_LENGTH) return t("opt.maxLen", { max: MAX_OPTION_LENGTH });
  if (INVALID_CHARS.test(s)) return t("opt.chars");
  if (s.startsWith(".")) return t("opt.dot");
  return null;
}

export type OptionListResult = { ok: true; list: string[] } | { ok: false; error: string };

/** Listeyi kirpar ve dogrular: 1-30 oge, benzersiz (buyuk/kucuk harf duyarsiz). */
export function validateOptionList(input: readonly string[], label = "List", t: TFunction = DEFAULT_T): OptionListResult {
  const list = input.map((v) => v.trim());
  if (list.length === 0) return { ok: false, error: t("opt.minOne", { label }) };
  if (list.length > MAX_OPTIONS) return { ok: false, error: t("opt.maxOpts", { label, max: MAX_OPTIONS }) };
  const seen = new Set<string>();
  for (const v of list) {
    const err = optionError(v, t);
    if (err) return { ok: false, error: `${label} "${v}": ${err}` };
    const k = v.toLocaleLowerCase("tr");
    if (seen.has(k)) return { ok: false, error: t("opt.dup", { label, v }) };
    seen.add(k);
  }
  return { ok: true, list };
}

/** Kayitli JSON'dan liste; bozuk/bos ise varsayilan. */
export function parseOptionList(raw: string | null | undefined, kind: MockupOptionKind): string[] {
  if (raw) {
    try {
      const j: unknown = JSON.parse(raw);
      if (Array.isArray(j) && j.every((x) => typeof x === "string")) {
        const r = validateOptionList(j);
        if (r.ok) {
          const legacy = LEGACY_DEFAULT_MOCKUP_OPTIONS[kind]?.some((d) => d.length === r.list.length && d.every((x, i) => x === r.list[i]));
          return legacy ? [...DEFAULT_MOCKUP_OPTIONS[kind]] : r.list;
        }
      }
    } catch {
      // varsayilana dus
    }
  }
  return [...DEFAULT_MOCKUP_OPTIONS[kind]];
}

/** Secimi temizler: kirp, bos ve tekrarlari at (ilk gorulen kalir). */
export function cleanSelection(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const t = v.trim();
    const k = t.toLocaleLowerCase("tr");
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

/** Bir mockup satirindaki JSON dizi (bozuksa bos). */
export function parseStoredList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const j: unknown = JSON.parse(raw);
    return Array.isArray(j) ? cleanSelection(j.filter((x): x is string => typeof x === "string")) : [];
  } catch {
    return [];
  }
}

/** Secili degerleri Ayarlar listesi sirasina dizer; listede olmayanlar sona (kendi sirasiyla) gider. */
export function orderBySettings(selected: readonly string[], list: readonly string[]): string[] {
  const inList = list.filter((o) => selected.includes(o));
  return [...inList, ...selected.filter((s) => !list.includes(s))];
}

/** Dropdown secenekleri: ayar listesi + (listede olmayan) mevcut degerler kaybolmasin (once ekstralar). */
export function optionsWith(list: readonly string[], current: readonly string[] = []): string[] {
  return [...current.filter((c) => !list.includes(c)), ...list];
}

/** Baski kutusu rolu -> "Tasarim yeri" adaylari (ilk bulunan listedeki kullanilir; eski listeler icin geri donus adaylari var). */
const ROLE_PLACEMENT: Record<DesignRole, readonly string[]> = {
  front: ["Front","Ön"],
  back: ["Back","Arka"],
  sleeve: ["Right Sleeve Outer","Right sleeve","Sağ Kol Dış","Sağ Kol"],
  sleeve_right_inner: ["Right Sleeve Inner","Right sleeve","Sağ Kol İç","Sağ Kol"],
  sleeve_left_outer: ["Left Sleeve Outer","Left sleeve","Sol Kol Dış","Sol Kol"],
  sleeve_left_inner: ["Left Sleeve Inner","Left sleeve","Sol Kol İç","Sol Kol"],
  collar: ["Collar","Yaka"],
  pocket: ["Pocket","Cep"],
  shoulder_right: ["Right shoulder","Sağ Omuz"],
  shoulder_left: ["Left Shoulder","Sol Omuz"],
};
export function suggestPlacements(roles: readonly DesignRole[], list: readonly string[]): string[] {
  const want = new Set<string>();
  for (const r of roles) {
    const hit = list.includes(r) ? r : ROLE_PLACEMENT[r].find((c) => list.includes(c));
    if (hit) want.add(hit);
  }
  return orderBySettings([...want], list);
}
