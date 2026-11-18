// Drive Picker ile eklenen profil medyasi: saf siniflandirma ve limit kontrolu (istemci + sunucu).
import { isVideoDurationOk, VIDEO_MIN_SEC, VIDEO_MAX_SEC } from "@/lib/etsy/limits";
import { IMAGE_MIME_TYPES, MAX_BLANK_MOCKUPS, MAX_FIXED_PHOTOS, MAX_MEDIA_BYTES, VIDEO_MIME_TYPES } from "./types";

export type PickedKind = "photo" | "video" | "image" | "rejected";

/** photo: sabit foto adayi (WebP degil) | video | image: bos mockup adayi (WebP olabilir) | rejected */
export function classifyPicked(mimeType: string, sizeBytes?: number): { kind: PickedKind; reason?: string } {
  if (sizeBytes !== undefined && sizeBytes > MAX_MEDIA_BYTES) return { kind: "rejected", reason: "Dosya çok büyük (en fazla 100 MB)." };
  if ((VIDEO_MIME_TYPES as readonly string[]).includes(mimeType)) return { kind: "video" };
  if ((IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) return { kind: mimeType === "image/webp" ? "image" : "photo" };
  return { kind: "rejected", reason: "Desteklenmeyen dosya türü." };
}

export type MediaLimitInput = { photos: number; hasVideo: boolean; mockups: number };

/** Eklenecek foto/video sayisi limitlere uyuyor mu? Hata metni ya da null. */
export function checkMediaLimits(cur: MediaLimitInput, add: { photos: number; videos: number }): string | null {
  if (add.videos > 1) return "En fazla bir video seçilebilir (Etsy tek video kabul eder).";
  if (add.videos === 1 && cur.hasVideo) return "Profilde zaten bir video var; önce onu silin.";
  if (cur.photos + add.photos > MAX_FIXED_PHOTOS) return `En fazla ${MAX_FIXED_PHOTOS} sabit fotoğraf eklenebilir (şu an ${cur.photos}).`;
  return null;
}

export function checkMockupLimit(current: number, adding: number): string | null {
  return current + adding > MAX_BLANK_MOCKUPS ? `Bir profilde en fazla ${MAX_BLANK_MOCKUPS} boş mockup olabilir.` : null;
}

/** Video suresi biliniyorsa Etsy kuralina bakar; bilinmiyorsa (Drive henuz islemedi) null + uyari icin false doner. */
export function checkPickedVideoDuration(durationSec: number | null): { error: string | null; unknown: boolean } {
  if (durationSec === null) return { error: null, unknown: true };
  return { error: isVideoDurationOk(durationSec) ? null : `Video süresi ${VIDEO_MIN_SEC}–${VIDEO_MAX_SEC} saniye arasında olmalı (Etsy kuralı).`, unknown: false };
}
