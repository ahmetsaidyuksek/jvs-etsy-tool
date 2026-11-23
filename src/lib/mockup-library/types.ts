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
export const LIBRARY_FOLDER_NAME = "Boş Mockuplar";
export const MAX_LIBRARY_MOCKUPS = 500;
export const MAX_MOCKUP_COLORS = 100;
export const MAX_COLOR_NAME_LENGTH = 40;
export const MAX_GARMENT_TYPE_LENGTH = 40;
export const SHADES = ["light", "dark"] as const;
export type Shade = (typeof SHADES)[number];
export const SHADE_LABELS: Record<Shade, string> = { light: "açık", dark: "koyu" };

export const asShade = (v: unknown): Shade => (v === "dark" ? "dark" : "light");

export type MockupColorDTO = { id: string; name: string; shade: Shade; rank: number; mockupCount: number };

export type LibraryMockupDTO = {
  id: string;
  colorId: string;
  colorName: string;
  shade: Shade;
  garmentType: string;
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

export type LibraryState = { colors: MockupColorDTO[]; mockups: LibraryMockupDTO[]; connected: boolean };
export const EMPTY_LIBRARY_STATE: LibraryState = { colors: [], mockups: [], connected: false };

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
export const colorKey = (name: string): string => name.trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");

const id64 = z.string().min(1).max(64);
const dimension = z.number().int().min(1).max(100000).optional();
const garment = z.string().trim().max(MAX_GARMENT_TYPE_LENGTH, `Tişört türü en fazla ${MAX_GARMENT_TYPE_LENGTH} karakter`);
const note = z.string().trim().max(40, "Açıklama en fazla 40 karakter");

export const prepareLibraryMockupSchema = z
  .object({
    origin: z.string().min(1).max(300),
    name: z.string().min(1).max(255),
    mimeType: z.string().min(1).max(100),
    size: z.number().int().min(1, "Boş dosya yüklenemez").max(MAX_MEDIA_BYTES, "Dosya çok büyük (en fazla 100 MB)"),
    width: dimension,
    height: dimension,
    colorId: id64,
    garmentType: garment.optional(),
    genders: selectionSchema("Cinsiyet"),
    placements: selectionSchema("Tasarım yeri"),
    views: selectionSchema("Görünüm"),
    viewNote: note.optional(),
  })
  .superRefine((v, ctx) => {
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(v.mimeType)) ctx.addIssue({ code: "custom", message: "Görsel PNG, JPEG veya WebP olmalı." });
  });
export type PrepareLibraryMockupInput = z.input<typeof prepareLibraryMockupSchema>;

export const libraryImportFileSchema = z.object({
  driveFileId: driveIdSchema,
  colorId: id64,
  garmentType: garment.optional(),
  genders: selectionSchema("Cinsiyet"),
  placements: selectionSchema("Tasarım yeri"),
  views: selectionSchema("Görünüm"),
  viewNote: note.optional(),
});
export type LibraryImportFile = z.input<typeof libraryImportFileSchema>;

export const libraryMockupPatchSchema = z.object({
  colorId: id64.optional(),
  garmentType: garment.optional(),
  genders: selectionSchema("Cinsiyet"),
  placements: selectionSchema("Tasarım yeri"),
  views: selectionSchema("Görünüm"),
  viewNote: note.optional(),
});

/** Profil baglantisinin etkin rengi: baglanti degeri varsa o, yoksa mockup rengi adi. */
export const effectiveColorValue = (linkColorValue: string | null | undefined, colorName: string): string => (linkColorValue && linkColorValue.trim() ? linkColorValue : colorName);

/** Filtre degeri: "" = hepsi. */
export type LibraryFilters = { color: string; garmentType: string; gender: string; placement: string; view: string };
export const EMPTY_FILTERS: LibraryFilters = { color: "", garmentType: "", gender: "", placement: "", view: "" };

export function filterMockups(list: readonly LibraryMockupDTO[], f: LibraryFilters): LibraryMockupDTO[] {
  return list.filter(
    (m) =>
      (!f.color || m.colorId === f.color) &&
      (!f.garmentType || m.garmentType === f.garmentType) &&
      (!f.gender || m.genders.includes(f.gender)) &&
      (!f.placement || m.placements.includes(f.placement)) &&
      (!f.view || m.views.includes(f.view)),
  );
}
