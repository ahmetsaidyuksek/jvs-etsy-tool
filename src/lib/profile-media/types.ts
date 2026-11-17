// Profil medyasi (sabit fotograf/video, bos mockup): istemci ve sunucu ortak sabitleri, tipleri ve adlandirma.
import { z } from "zod";
import { PRINT_ALIGNS, PRINT_ROLES, type PrintArea } from "@/lib/mockups/geometry";

export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const VIDEO_MIME_TYPES = ["video/mp4", "video/quicktime", "video/webm"] as const;
export const MAX_MEDIA_BYTES = 100 * 1024 * 1024;
/** Etsy bir ilanda en fazla 20 gorsel (mockup + sabit fotograf) ve 1 video kabul eder. */
export const MAX_LISTING_IMAGES = 20;
/** En az 1 mockup'a yer birakmak icin sabit fotograf ust siniri. */
export const MAX_FIXED_PHOTOS = MAX_LISTING_IMAGES - 1;
export const MAX_BLANK_MOCKUPS = 60;
/** Etsy video suresi siniri (saniye) */
export const VIDEO_MIN_SEC = 5;
export const VIDEO_MAX_SEC = 15;

export const MEDIA_KINDS = ["photo", "video", "mockup"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];
export const MEDIA_STATUSES = ["pending", "uploaded", "failed"] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];

export const FIXED_PHOTO_POSITIONS = ["after", "before"] as const;
export type FixedPhotosPosition = (typeof FIXED_PHOTO_POSITIONS)[number];
export const FIXED_PHOTO_POSITION_LABELS: Record<FixedPhotosPosition, string> = {
  after: "Mockup'lardan sonra",
  before: "Mockup'lardan önce",
};

export const MEDIA_FOLDER_NAMES = { fixed: "Sabit görseller", mockups: "Boş mockuplar" } as const;
export const PROFILES_FOLDER_NAME = "_Profiller";

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};
export const mimeExtension = (mime: string): string => MIME_EXT[mime] ?? "bin";

export function isVideoDurationOk(sec: number | null | undefined): boolean {
  return typeof sec === "number" && Number.isFinite(sec) && sec >= VIDEO_MIN_SEC && sec <= VIDEO_MAX_SEC;
}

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

/** `<Renk> - <görünüm> - 01.png` */
export function mockupFileName(color: string, view: string, seq: number, mime: string): string {
  const c = sanitizeName(color) || "Renk";
  const v = sanitizeName(view) || "Görünüm";
  return `${c} - ${v} - ${pad2(seq)}.${mimeExtension(mime)}`;
}

/** Mevcut dosya adlari arasinda henuz kullanilmayan en kucuk sira numarasi (1'den). */
export function nextSeq(existing: readonly string[], build: (seq: number) => string): number {
  const used = new Set(existing.map((n) => n.toLowerCase()));
  for (let i = 1; i < 1000; i++) if (!used.has(build(i).toLowerCase())) return i;
  return existing.length + 1;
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
};

export type BlankMockupDTO = {
  id: string;
  colorValue: string;
  viewLabel: string;
  rank: number;
  fileName: string;
  originalName: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  status: MediaStatus;
  printAreas: PrintArea[];
};

export type ProfileMediaState = {
  fixedPhotosPosition: FixedPhotosPosition;
  photos: ProfileMediaDTO[];
  video: ProfileMediaDTO | null;
  mockups: BlankMockupDTO[];
};

export const EMPTY_MEDIA_STATE: ProfileMediaState = { fixedPhotosPosition: "after", photos: [], video: null, mockups: [] };

// --- Dogrulama semalari ---------------------------------------------------------------

const id64 = z.string().min(1).max(64);
export const driveIdSchema = z.string().regex(/^[A-Za-z0-9_-]{10,200}$/, "Geçersiz Drive kimliği.");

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
    colorValue: z.string().trim().min(1).max(100).optional(),
    viewLabel: z.string().trim().min(1, "Görünüm adı gerekli").max(40, "Görünüm adı en fazla 40 karakter").optional(),
  })
  .superRefine((v, ctx) => {
    const isVideo = v.kind === "video";
    const allowed: readonly string[] = isVideo ? VIDEO_MIME_TYPES : IMAGE_MIME_TYPES;
    if (!allowed.includes(v.mimeType)) {
      ctx.addIssue({
        code: "custom",
        message: isVideo ? "Video MP4, MOV veya WebM olmalı." : "Görsel PNG, JPEG veya WebP olmalı.",
      });
    }
    if (isVideo && !isVideoDurationOk(v.durationSec)) {
      ctx.addIssue({ code: "custom", message: `Video süresi ${VIDEO_MIN_SEC}–${VIDEO_MAX_SEC} saniye arasında olmalı (Etsy kuralı).` });
    }
    if (v.kind === "mockup" && (!v.colorValue || !v.viewLabel)) {
      ctx.addIssue({ code: "custom", message: "Mockup için renk ve görünüm adı gerekli." });
    }
  });
export type PrepareMediaInput = z.input<typeof prepareMediaSchema>;

export const printAreaSchema = z.object({
  id: z.string().min(1).max(40),
  role: z.enum(PRINT_ROLES),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  w: z.number().min(0).max(1),
  h: z.number().min(0).max(1),
  align: z.enum(PRINT_ALIGNS),
});

export const mediaIdSchema = id64;
