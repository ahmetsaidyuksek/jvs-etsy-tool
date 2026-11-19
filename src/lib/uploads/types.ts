// Tasarim yukleme: istemci ve sunucu ortak tipleri ve dogrulama semalari.
import { z } from "zod";
import { MAX_DESIGNS_PER_SKU } from "@/lib/etsy/limits";
import { INK_TONES } from "@/lib/profiles/types";
import { FILE_ROLE_LABELS } from "@/lib/sections/types";
import { DESIGN_ROLES, MAX_FILES_PER_DESIGN } from "@/lib/design-roles";

export const UPLOAD_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const UPLOAD_EXTENSIONS = ["png", "jpg", "jpeg", "webp"] as const;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_FILES_PER_BATCH = 300;
export const MAX_SKUS_PER_CALL = 25;
/** Etsy "Design" acilir listesi en fazla 30 secenek tasir (tek kaynak: etsy/limits.ts). */
export { MAX_DESIGNS_PER_SKU };
/** Tek sunucu çağrısında hazırlanabilecek toplam dosya sayısı (oturum açma süresi için) */
export const MAX_FILES_PER_CALL = 160;

export const MIME_EXTENSION: Record<(typeof UPLOAD_MIME_TYPES)[number], string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const key = z.string().min(1).max(64);

const ROLES3 = DESIGN_ROLES;
const EXT_MIME: Record<string, (typeof UPLOAD_MIME_TYPES)[number]> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

const fileSchema = z
  .object({
    clientKey: key,
    name: z.string().min(1).max(255),
    role: z.enum(ROLES3),
    ext: z.enum(UPLOAD_EXTENSIONS),
    mimeType: z.enum(UPLOAD_MIME_TYPES),
    size: z.number().int().min(1, "Boş dosya yüklenemez").max(MAX_FILE_BYTES, "Dosya çok büyük (en fazla 100 MB)"),
  })
  .refine((f) => EXT_MIME[f.ext] === f.mimeType, "Dosya uzantısı ve türü uyuşmuyor");

const designSchema = z
  .object({
    clientKey: key,
    inkTone: z.enum(INK_TONES),
    /** Ön dosyanın özgün adı (yalnızca bilgi) */
    originalName: z.string().max(255).optional(),
    files: z.array(fileSchema).min(1).max(MAX_FILES_PER_DESIGN),
  })
  .superRefine((d, ctx) => {
    for (const role of ROLES3) {
      if (d.files.filter((f) => f.role === role).length > 1) {
        ctx.addIssue({ code: "custom", message: `Bir tasarımda en fazla bir ${FILE_ROLE_LABELS[role]} dosyası olabilir` });
      }
    }
    if (!d.files.some((f) => f.role === "front")) {
      ctx.addIssue({ code: "custom", message: "Her tasarımda bir Ön dosya olmalı" });
    }
  });

const designsSchema = z.array(designSchema).min(1, "En az bir tasarım olmalı").max(MAX_DESIGNS_PER_SKU, `Bir SKU'da en fazla ${MAX_DESIGNS_PER_SKU} tasarım olabilir`);

export const prepareUploadSchema = z
  .object({
    origin: z.string().min(1).max(300),
    skus: z
      .array(
        z.object({
          clientKey: key,
          sectionId: z.string().min(1, "Bölüm seçilmeli").max(64),
          designs: designsSchema,
        }),
      )
      .min(1)
      .max(MAX_SKUS_PER_CALL, `Bir seferde en fazla ${MAX_SKUS_PER_CALL} SKU hazırlanabilir`),
  })
  .refine((v) => v.skus.reduce((n, s) => n + s.designs.reduce((m, d) => m + d.files.length, 0), 0) <= MAX_FILES_PER_CALL, {
    message: `Bir seferde en fazla ${MAX_FILES_PER_CALL} dosya hazırlanabilir`,
  });
export type PrepareUploadInput = z.infer<typeof prepareUploadSchema>;

/** Var olan SKU'ya yeni tasarımlar ekleme (N+1...). */
export const addDesignsSchema = z
  .object({
    origin: z.string().min(1).max(300),
    skuId: z.string().min(1).max(64),
    designs: designsSchema,
  })
  .refine((v) => v.designs.reduce((m, d) => m + d.files.length, 0) <= MAX_FILES_PER_CALL, {
    message: `Bir seferde en fazla ${MAX_FILES_PER_CALL} dosya hazırlanabilir`,
  });
export type AddDesignsInput = z.infer<typeof addDesignsSchema>;

export type PreparedFile = {
  clientKey: string;
  skuFileId: string | null;
  uploadUrl: string | null;
  /** Drive'a verilen ad, ör. "CHR-0001 - 2 - arka.png" */
  fileName?: string;
  error?: string;
};
export type PreparedDesign = { clientKey: string; designId: string | null; number: number | null; files: PreparedFile[] };
export type PreparedSku = {
  clientKey: string;
  skuId: string | null;
  code: string | null;
  sectionId: string;
  designs: PreparedDesign[];
  /** SKU hiç oluşturulamadıysa veya klasör hazırlanamadıysa */
  error?: string;
};
export type PrepareUploadResult = { skus: PreparedSku[] };
