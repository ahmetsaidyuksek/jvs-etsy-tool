// Bos mockup secenekleri (Cinsiyet / Tasarim yeri / Gorunum; Ayarlar'da duzenlenir): SAF dogrulama, istemci ve sunucu ortak.
import type { DesignRole } from "@/lib/design-roles";

export const MOCKUP_OPTION_KINDS = ["genders", "placements", "views"] as const;
export type MockupOptionKind = (typeof MOCKUP_OPTION_KINDS)[number];
export type MockupOptionLists = Record<MockupOptionKind, string[]>;

export const MOCKUP_OPTION_LABELS: Record<MockupOptionKind, string> = { genders: "Cinsiyet", placements: "Tasarım yeri", views: "Görünüm" };
export const MOCKUP_OPTION_KEYS: Record<MockupOptionKind, string> = {
  genders: "mockup_genders",
  placements: "mockup_placements",
  views: "mockup_views",
};
export const DEFAULT_MOCKUP_OPTIONS: Record<MockupOptionKind, readonly string[]> = {
  genders: ["Kadın", "Erkek", "Unisex", "Çocuk"],
  placements: ["Ön", "Arka", "Sağ Kol", "Sol Kol", "Yaka"],
  views: ["Ön", "Arka", "Yan", "Model", "Flat Lay", "Katlı", "Askıda", "Detay"],
};
export const defaultMockupOptionLists = (): MockupOptionLists => ({
  genders: [...DEFAULT_MOCKUP_OPTIONS.genders],
  placements: [...DEFAULT_MOCKUP_OPTIONS.placements],
  views: [...DEFAULT_MOCKUP_OPTIONS.views],
});

export const MAX_OPTION_LENGTH = 40;
export const MAX_OPTIONS = 30;
const INVALID_CHARS = /[\\/:*?"<>|\u0000-\u001f]/;

/** Tek secenek hatasi ya da null. */
export function optionError(v: string): string | null {
  const t = v.trim();
  if (!t) return "Değer boş olamaz.";
  if (t.length > MAX_OPTION_LENGTH) return `En fazla ${MAX_OPTION_LENGTH} karakter olmalı.`;
  if (INVALID_CHARS.test(t)) return 'Şu karakterleri içeremez: \\ / : * ? " < > |';
  if (t.startsWith(".")) return "Nokta ile başlayamaz.";
  return null;
}

export type OptionListResult = { ok: true; list: string[] } | { ok: false; error: string };

/** Listeyi kirpar ve dogrular: 1-30 oge, benzersiz (buyuk/kucuk harf duyarsiz). */
export function validateOptionList(input: readonly string[], label = "Liste"): OptionListResult {
  const list = input.map((v) => v.trim());
  if (list.length === 0) return { ok: false, error: `${label}: en az bir seçenek olmalı.` };
  if (list.length > MAX_OPTIONS) return { ok: false, error: `${label}: en fazla ${MAX_OPTIONS} seçenek olabilir.` };
  const seen = new Set<string>();
  for (const v of list) {
    const err = optionError(v);
    if (err) return { ok: false, error: `${label} "${v}": ${err}` };
    const k = v.toLocaleLowerCase("tr");
    if (seen.has(k)) return { ok: false, error: `${label}: "${v}" birden fazla kez eklenmiş.` };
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
        if (r.ok) return r.list;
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

/** Baski kutusu rollerinden "Tasarim yeri" onerisi (Ayarlar listesinde karsiligi olanlar, liste sirasinda). */
const ROLE_PLACEMENT: Record<DesignRole, string> = {
  front: "Ön",
  back: "Arka",
  sleeve: "Sağ Kol",
  sleeve_right_inner: "Sağ Kol",
  sleeve_left_outer: "Sol Kol",
  sleeve_left_inner: "Sol Kol",
  collar: "Yaka",
};
export function suggestPlacements(roles: readonly DesignRole[], list: readonly string[]): string[] {
  const want = new Set(roles.map((r) => ROLE_PLACEMENT[r]));
  return orderBySettings([...want].filter((w) => list.includes(w)), list);
}
