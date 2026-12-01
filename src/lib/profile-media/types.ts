// Profil medyasi (sabit fotograf/video) + bos mockup adlandirma/DTO yardimcilari: istemci ve sunucu ortak sabitleri ve tipleri.
// Bos mockup kutuphanesi (global) icin bkz. src/lib/mockup-library.
import { z } from "zod";
import { parseStoredList } from "./options";
import {
  IMAGES_MAX,
  VIDEO_MAX_SEC,
  VIDEO_MIME_TYPES,
  VIDEO_MIN_SEC,
  isVideoDurationOk,
} from "@/lib/etsy/limits";
import { ALIGN_H, ALIGN_V, MAX_MINI_SCALE, MIN_MINI_SCALE, PRINT_ROLES, PRINT_SIZES, type PrintArea } from "@/lib/mockups/geometry";

export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export { VIDEO_MIME_TYPES, VIDEO_MIN_SEC, VIDEO_MAX_SEC, isVideoDurationOk };
export const MAX_MEDIA_BYTES = 100 * 1024 * 1024;
/** Etsy bir ilanda en fazla 20 gorsel (mockup + sabit fotograf) ve 1 video kabul eder. */
export const MAX_LISTING_IMAGES = IMAGES_MAX;
/** En az 1 mockup'a yer birakmak icin sabit fotograf ust siniri. */
export const MAX_FIXED_PHOTOS = MAX_LISTING_IMAGES - 1;

export const MEDIA_KINDS = ["photo", "video"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const MEDIA_STATUSES = ["pending", "uploaded", "failed"] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export const FIXED_PHOTO_POSITIONS = ["after", "before"] as const;
export type FixedPhotosPosition = (typeof FIXED_PHOTO_POSITIONS)[number];
export const FIXED_PHOTO_POSITION_LABELS: Record<FixedPhotosPosition, string> = {
  after: "Mockup'lardan sonra",
  before: "Mockup'lardan önce",
};

export const MEDIA_FOLDER_NAMES = { fixed: "Fixed Images" } as const;
export const PROFILES_FOLDER_NAME = "Profiles";

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
};
export const mimeExtension = (mime: string): string => MIME_EXT[mime] ?? "bin";


// --- Adlandirma ------------------------------------------------------------------

/** Dosya/klasor adi icin guvenli metin: yasak karakterler ve kontrol karakterleri atilir, bosluklar sadelesir. */
export function sanitizeName(text: string, maxLen = 60): string {
  const t = text
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, maxLen)
    .trim();
  return t;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `Sabit - 01.jpg` */
export function photoFileName(seq: number, mime: string): string {
  return `Sabit - ${pad2(seq)}.${mimeExtension(mime)}`;
}

/** `Video.mp4` */
export function videoFileName(mime: string): string {
  return `Video.${mimeExtension(mime)}`;
}

/** Gorunum / aciklama alani azami uzunlugu. */
export const MAX_VIEW_LENGTH = 40;

export type MockupNameParts = { colorValue: string; garmentType: string; genders: readonly string[]; placements: readonly string[]; views: readonly string[]; viewNote: string };

const joinMulti = (values: readonly string[]): string =>
  values
    .map((v) => sanitizeName(v))
    .filter(Boolean)
    .join(" + ");

/** `Renk - Tişört türü - Cinsiyet - Tasarım yeri - Görünüm - Açıklama.ext`; çoklu değerler " + " ile, boş parçalar tamamen atlanır (çakışma eki YOK). */
export function mockupFileName(p: MockupNameParts, mime: string): string {
  const parts = [sanitizeName(p.colorValue) || "Renk", sanitizeName(p.garmentType), joinMulti(p.genders), joinMulti(p.placements), joinMulti(p.views), sanitizeName(p.viewNote)].filter(Boolean);
  return `${parts.join(" - ")}.${mimeExtension(mime)}`;
}

/** Gorunum alani tek metin olarak (eski `viewLabel` uyumlulugu ve kisa gosterim): secimler " + " ile. */
export function viewLabelOf(views: readonly string[]): string {
  return views.join(" + ");
}

/** Satirdan etkin alanlar: `views` bossa eski `viewLabel` tek gorunum sayilir (okuma zamani yedegi). */
export function mockupFieldsOf(r: { viewLabel: string; viewNote: string; genders: string; placements: string; views: string }): Omit<MockupNameParts, "colorValue" | "garmentType"> {
  const views = parseStoredList(r.views);
  const legacy = r.viewLabel.trim();
  return {
    genders: parseStoredList(r.genders),
    placements: parseStoredList(r.placements),
    views: views.length === 0 && legacy ? [legacy] : views,
    viewNote: r.viewNote,
  };
}

/** `name.ext` adi, `taken` (buyuk/kucuk harf duyarsiz) icinde varsa `name (2).ext`, `name (3).ext`... verir. */
export function uniqueFileName(name: string, taken: Iterable<string>): string {
  const used = new Set<string>();
  for (const t of taken) used.add(t.toLowerCase());
  if (!used.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let i = 2; i < 10000; i++) {
    const cand = `${stem} (${i})${ext}`;
    if (!used.has(cand.toLowerCase())) return cand;
  }
  return name;
}

/** Mevcut dosya adlari arasinda henuz kullanilmayan en kucuk sira numarasi (1'den). */
export function nextSeq(existing: readonly string[], build: (seq: number) => string): number {
  const used = new Set(existing.map((n) => n.toLowerCase()));
  for (let i = 1; i < 1000; i++) if (!used.has(build(i).toLowerCase())) return i;
  return existing.length + 1;
}

export type MockupNameRow = MockupNameParts & { id: string; mimeType: string; rank: number; createdAt: Date | number };

/**
 * Kutuphanenin TUM bos mockup'lari icin hedef dosya adlari (id -> ad). Sira: createdAt, rank, id; ayni ad cikarsa
 * sonrakiler " (2)", " (3)" alir. Kesinlikle deterministik; kutuphanede iki hedef ad asla cakismaz.
 */
export function planMockupNames(rows: readonly MockupNameRow[]): Map<string, string> {
  const t = (d: Date | number) => (typeof d === "number" ? d : d.getTime());
  const sorted = [...rows].sort((a, b) => t(a.createdAt) - t(b.createdAt) || a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out = new Map<string, string>();
  const taken: string[] = [];
  for (const r of sorted) {
    const name = uniqueFileName(mockupFileName(r, r.mimeType), taken);
    taken.push(name);
    out.set(r.id, name);
  }
  return out;
}

// --- DTO'lar ---------------------------------------------------------------------

export type ProfileMediaDTO = {
  id: string;
  kind: "photo" | "video";
  fileName: string;
  originalName: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  rank: number;
  status: MediaStatus;
  /** status=failed + Drive kimligi var: dosya Drive'da bulunamadi (senkron isaretledi) */
  driveMissing?: boolean;
};

/** Profile BAGLI kutuphane mockup'i (profil formunda salt okunur). colorValue = profilde hizmet ettigi renk (baglanti degeri ya da mockup rengi adi). */
export type BlankMockupDTO = {
  /** Kutuphane mockup kimligi (eski BlankMockup kimligiyle ayni) */
  id: string;
  colorValue: string;
  /** Mockup'in kutuphane rengi adi */
  colorName: string;
  garmentType: string;
  /** Gorunum ozeti (views " + " ile; eski satirlarda eski deger) */
  viewLabel: string;
  genders: string[];
  placements: string[];
  /** Etkin gorunumler (views bossa eski viewLabel) */
  views: string[];
  viewNote: string;
  rank: number;
  fileName: string;
  originalName: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  status: MediaStatus;
  driveMissing?: boolean;
  printAreas: PrintArea[];
};

export type ProfileMediaState = {
  /** Profilin Drive klasoru (Picker acilis klasoru icin; yoksa null) */
  profileFolderId?: string | null;
  fixedPhotosPosition: FixedPhotosPosition;
  photos: ProfileMediaDTO[];
  video: ProfileMediaDTO | null;
  mockups: BlankMockupDTO[];
};

export const EMPTY_MEDIA_STATE: ProfileMediaState = { fixedPhotosPosition: "after", photos: [], video: null, mockups: [] };

// --- Dogrulama semalari ---------------------------------------------------------------

const id64 = z.string().min(1).max(64);
export const driveIdSchema = z.string().regex(/^[A-Za-z0-9_-]{10,200}$/, "Geçersiz Drive kimliği.");

/** Cok secimli alan (cinsiyet / tasarim yeri / gorunum): <= 10 oge, her biri 1-40 karakter. */
export const selectionSchema = (label: string) =>
  z.array(z.string().trim().min(1).max(40, `${label} değeri en fazla 40 karakter`)).max(10, `${label} en fazla 10 değer olabilir`).optional();

const dimension = z.number().int().min(1).max(100000).optional();

export const prepareMediaSchema = z
  .object({
    profileId: id64,
    origin: z.string().min(1).max(300),
    kind: z.enum(MEDIA_KINDS),
    name: z.string().min(1).max(255),
    mimeType: z.string().min(1).max(100),
    size: z.number().int().min(1, "Boş dosya yüklenemez").max(MAX_MEDIA_BYTES, "Dosya çok büyük (en fazla 100 MB)"),
    width: dimension,
    height: dimension,
    durationSec: z.number().min(0).max(100000).optional(),
  })
  .superRefine((v, ctx) => {
    const isVideo = v.kind === "video";
    const allowed: readonly string[] = isVideo ? VIDEO_MIME_TYPES : IMAGE_MIME_TYPES;
    if (!allowed.includes(v.mimeType)) {
      ctx.addIssue({
        code: "custom",
        message: isVideo ? "Video MP4 veya MOV olmalı." : "Görsel PNG, JPEG veya WebP olmalı.",
      });
    }
    if (isVideo && !isVideoDurationOk(v.durationSec)) {
      ctx.addIssue({ code: "custom", message: `Video süresi ${VIDEO_MIN_SEC}–${VIDEO_MAX_SEC} saniye arasında olmalı (Etsy kuralı).` });
    }
  });
export type PrepareMediaInput = z.input<typeof prepareMediaSchema>;

const printPointSchema = z.object({ x: z.number().min(-0.25).max(1.25), y: z.number().min(-0.25).max(1.25) });
export const printAreaSchema = z.object({
  id: z.string().min(1).max(40),
  role: z.enum(PRINT_ROLES),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
  alignH: z.enum(ALIGN_H),
  alignV: z.enum(ALIGN_V),
  size: z.enum(PRINT_SIZES).optional(),
  miniScale: z.number().min(MIN_MINI_SCALE).max(MAX_MINI_SCALE).optional(),
  rotation: z.number().min(-360).max(360).optional(),
  shading: z.number().min(0).max(1).optional(),
  warp: z.number().min(0).max(1).optional(),
  person: z.string().max(20).optional(),
  quad: z.tuple([printPointSchema, printPointSchema, printPointSchema, printPointSchema]).nullable().optional(),
});

export const mediaIdSchema = id64;
