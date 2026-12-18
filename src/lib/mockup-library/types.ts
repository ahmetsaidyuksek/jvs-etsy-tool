// Bos mockup KUTUPHANESI (global): istemci ve sunucu ortak sabitleri, DTO'lari ve dogrulama semalari. Saf modul ("server-only" yok).
//
// Veri modeli: MockupColor (ad benzersiz, ton light|dark) <- LibraryMockup.colorId; ProfileMockupLink(profileId, libraryMockupId, colorValue?)
// profili mockup'a baglar. Baglantinin `colorValue`'u doluysa mockup o PROFIL rengine hizmet eder (adlar farkliysa); bossa mockup rengi adi kullanilir.
import { z } from "zod";
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";
import type { PrintArea } from "@/lib/mockups/geometry";
import { IMAGE_MIME_TYPES, MAX_MEDIA_BYTES, driveIdSchema, selectionSchema, type MediaStatus } from "@/lib/profile-media/types";

export { driveIdSchema, selectionSchema };

/** Drive'da uygulama kok klasorunun altindaki kutuphane klasoru. */
export const LIBRARY_FOLDER_NAME = "Blank Mockups";
export const MAX_LIBRARY_MOCKUPS = 500;
export const MAX_MOCKUP_COLORS = 300;
/** Etsy varyasyon degeri siniri (20): ortak renk adi mockup, profil ve Etsy'de aynen kullanilir. */
export const MAX_COLOR_NAME_LENGTH = 20;
export const MAX_GARMENT_TYPE_LENGTH = 40;
export const SHADES = ["light", "dark"] as const;
export type Shade = (typeof SHADES)[number];
export const SHADE_LABELS: Record<Shade, string> = { light: "light", dark: "koyu" };

export const asShade = (v: unknown): Shade => (v === "dark" ? "dark" : "light");

/** Mockup formunda secilebilen katalog modeli (Tur ve Kime alanlariyla). */
export type CatalogModelOption = { id: string; label: string; kind: string; ageGroup: string; audience: string[]; colorIds: string[]; printPlaces: string[]; mockupViews: string[] };
/** Mockup yas grubu ('' = belirtilmemis) */
export const MOCKUP_AGE_GROUPS = ["adult", "youth", "baby"] as const;
const ageGroupSchema = z.string().max(20).optional();
/** Gecerli yas grubu ya da bos. */
export const asMockupAge = (v: unknown): string => ((MOCKUP_AGE_GROUPS as readonly unknown[]).includes(v) ? (v as string) : "");

export type MockupColorDTO = { id: string; name: string; shade: Shade; hex: string | null; rank: number; mockupCount: number };

export type LibraryMockupDTO = {
  id: string;
  colorId: string;
  colorName: string;
  shade: Shade;
  garmentType: string;
  /** Bagli katalog modelleri (bos = eski Tisort turu kurali) */
  modelIds: string[];
  ageGroup: string;
  angle: string;
  categories: string[];
  themes: string[];
  genders: string[];
  placements: string[];
  /** Etkin gorunumler (views bossa eski viewLabel) */
  views: string[];
  viewNote: string;
  fileName: string;
  originalName: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  status: MediaStatus;
  driveMissing?: boolean;
  printAreas: PrintArea[];
  /** Bagli oldugu profiller */
  linkedProfiles: { id: string; name: string }[];
};

/** Renk listesi siralamasi: elle (rank) ya da otomatik; otomatikte yeni/degisen renkler de hemen yerine oturur. */
export const COLOR_SORTS = ["manual", "alpha", "alpha-desc", "dark-first", "light-first"] as const;
export type ColorSort = (typeof COLOR_SORTS)[number];
export const asColorSort = (v: unknown): ColorSort => (COLOR_SORTS as readonly unknown[]).includes(v) ? (v as ColorSort) : "manual";

/** Renkleri secilen kipe gore siralar (saf). "manual" mevcut rank sirasini korur; esitlikte ad sirasi. */
export function sortColors<T extends { name: string; shade: Shade; rank: number }>(colors: readonly T[], mode: ColorSort): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true });
  const shadeOrder = (s: Shade) => (mode === "dark-first" ? (s === "dark" ? 0 : 1) : s === "light" ? 0 : 1);
  return [...colors].sort((a, b) => {
    switch (mode) {
      case "alpha":
        return byName(a, b);
      case "alpha-desc":
        return byName(b, a);
      case "dark-first":
      case "light-first":
        return shadeOrder(a.shade) - shadeOrder(b.shade) || byName(a, b);
      default:
        return a.rank - b.rank || byName(a, b);
    }
  });
}

export type LibraryState = { colors: MockupColorDTO[]; mockups: LibraryMockupDTO[]; connected: boolean; colorSort?: ColorSort };
export const EMPTY_LIBRARY_STATE: LibraryState = { colors: [], mockups: [], connected: false, colorSort: "manual" };

/** Renk adi hatasi ya da null (dosya adinda kullanildigi icin yasak karakterler reddedilir). */
export function colorNameError(raw: string, t: TFunction = DEFAULT_T): string | null {
  const s = raw.trim();
  if (!s) return t("opt.colorEmpty");
  if (s.length > MAX_COLOR_NAME_LENGTH) return t("opt.colorMax", { max: MAX_COLOR_NAME_LENGTH });
  if (/[\\/:*?"<>|\u0000-\u001f]/.test(s)) return t("opt.colorChars");
  if (s.startsWith(".")) return t("opt.colorDot");
  return null;
}

/** Benzersizlik anahtari: buyuk/kucuk harf (tr) ve fazla bosluk duyarsiz. */
/** "WHITE" ve "White" ayni renk: Turkce kucuk harfte I -> ı oldugu icin ı da i sayilir. */
export const colorKey = (name: string): string => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr").replace(/ı/g, "i");

const id64 = z.string().min(1).max(64);
const dimension = z.number().int().min(1).max(100000).optional();
/** Mockup'in bagli oldugu katalog modelleri (en fazla 20). */
const modelIdsSchema = z.array(z.string().min(1).max(64)).max(20).optional();
const garment = z.string().trim().max(MAX_GARMENT_TYPE_LENGTH, `Shirt type must be at most ${MAX_GARMENT_TYPE_LENGTH} characters`);
const note = z.string().trim().max(40, "Description must be at most 40 characters");

export const prepareLibraryMockupSchema = z
  .object({
    origin: z.string().min(1).max(300),
    name: z.string().min(1).max(255),
    mimeType: z.string().min(1).max(100),
    size: z.number().int().min(1, "Cannot upload an empty file").max(MAX_MEDIA_BYTES, "File exceeds 100 MB"),
    width: dimension,
    height: dimension,
    colorId: id64,
    garmentType: garment.optional(),
    modelIds: modelIdsSchema,
    ageGroup: ageGroupSchema,
    angle: ageGroupSchema,
    categories: selectionSchema("Category"),
    themes: selectionSchema("Theme"),
    genders: selectionSchema("Gender"),
    placements: selectionSchema("Design placement"),
    views: selectionSchema("Style"),
    viewNote: note.optional(),
  })
  .superRefine((v, ctx) => {
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(v.mimeType)) ctx.addIssue({ code: "custom", message: "Use a PNG, JPEG or WebP image." });
  });
export type PrepareLibraryMockupInput = z.input<typeof prepareLibraryMockupSchema>;

export const libraryImportFileSchema = z.object({
  driveFileId: driveIdSchema,
  colorId: id64,
  garmentType: garment.optional(),
  modelIds: modelIdsSchema,
  ageGroup: ageGroupSchema,
  angle: ageGroupSchema,
  categories: selectionSchema("Category"),
  themes: selectionSchema("Theme"),
  genders: selectionSchema("Gender"),
  placements: selectionSchema("Design placement"),
  views: selectionSchema("Style"),
  viewNote: note.optional(),
});
export type LibraryImportFile = z.input<typeof libraryImportFileSchema>;

export const libraryMockupPatchSchema = z.object({
  colorId: id64.optional(),
  ageGroup: ageGroupSchema,
  angle: ageGroupSchema,
  categories: selectionSchema("Category"),
  themes: selectionSchema("Theme"),
  garmentType: garment.optional(),
  modelIds: modelIdsSchema,
  genders: selectionSchema("Gender"),
  placements: selectionSchema("Design placement"),
  views: selectionSchema("Style"),
  viewNote: note.optional(),
});

/** Profil baglantisinin etkin rengi: baglanti degeri varsa o, yoksa mockup rengi adi. */
export const effectiveColorValue = (linkColorValue: string | null | undefined, colorName: string): string => (linkColorValue && linkColorValue.trim() ? linkColorValue : colorName);

/** Filtre degeri: "" = hepsi. */
export type LibraryFilters = { color: string; garmentType: string; model: string; gender: string; placement: string; view: string; category: string; theme: string };
export const EMPTY_FILTERS: LibraryFilters = { color: "", garmentType: "", model: "", gender: "", placement: "", view: "", category: "", theme: "" };

export function filterMockups(list: readonly LibraryMockupDTO[], f: LibraryFilters): LibraryMockupDTO[] {
  return list.filter(
    (m) =>
      (!f.color || m.colorId === f.color) &&
      (!f.garmentType || m.garmentType === f.garmentType) &&
      (!f.model || m.modelIds.includes(f.model)) &&
      (!f.gender || m.genders.includes(f.gender)) &&
      (!f.placement || m.placements.includes(f.placement)) &&
      (!f.view || m.views.includes(f.view)) &&
      (!f.category || m.categories.includes(f.category)) &&
      (!f.theme || m.themes.includes(f.theme)),
  );
}

/** "Import colors from a profile" seçicisi: renk varyasyonu olan profil. */
export type ColorProfileOption = { id: string; name: string; colorCount: number };
