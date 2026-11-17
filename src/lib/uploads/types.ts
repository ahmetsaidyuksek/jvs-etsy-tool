// Tasarim yukleme: istemci ve sunucu ortak tipleri ve dogrulama semalari.
import { z } from "zod";
import { INK_TONES } from "@/lib/profiles/types";
import { FILE_ROLES } from "@/lib/sections/types";

export const UPLOAD_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const UPLOAD_EXTENSIONS = ["png", "jpg", "jpeg", "webp"] as const;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_FILES_PER_BATCH = 300;
export const MAX_GROUPS_PER_CALL = 25;
export const MAX_FILES_PER_GROUP = 12;

export const MIME_EXTENSION: Record<(typeof UPLOAD_MIME_TYPES)[number], string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const key = z.string().min(1).max(64);

export const prepareUploadSchema = z.object({
  origin: z.string().min(1).max(300),
  groups: z
    .array(
      z.object({
        clientKey: key,
        sectionId: z.string().min(1, "Bölüm seçilmeli").max(64),
        displayName: z.string().trim().min(1, "Tasarım adı boş olamaz").max(200, "Tasarım adı en fazla 200 karakter olabilir"),
        inkTone: z.enum(INK_TONES),
        files: z
          .array(
            z.object({
              clientKey: key,
              name: z.string().min(1).max(255),
              role: z.enum(FILE_ROLES),
              mimeType: z.enum(UPLOAD_MIME_TYPES),
              size: z.number().int().min(1, "Boş dosya yüklenemez").max(MAX_FILE_BYTES, "Dosya çok büyük (en fazla 100 MB)"),
            }),
          )
          .min(1, "Her tasarımda en az bir dosya olmalı")
          .max(MAX_FILES_PER_GROUP, `Bir tasarımda en fazla ${MAX_FILES_PER_GROUP} dosya olabilir`),
      }),
    )
    .min(1)
    .max(MAX_GROUPS_PER_CALL, `Bir seferde en fazla ${MAX_GROUPS_PER_CALL} tasarım hazırlanabilir`),
});
export type PrepareUploadInput = z.infer<typeof prepareUploadSchema>;

export type PreparedFile = { clientKey: string; skuFileId: string | null; uploadUrl: string | null; error?: string };
export type PreparedSku = {
  clientKey: string;
  skuId: string | null;
  code: string | null;
  sectionId: string;
  files: PreparedFile[];
  /** SKU hiç oluşturulamadıysa veya klasör hazırlanamadıysa */
  error?: string;
};
export type PrepareUploadResult = { skus: PreparedSku[] };
