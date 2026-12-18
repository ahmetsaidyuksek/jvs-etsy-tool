// Drive Picker ile eklenen profil medyasi: saf siniflandirma ve limit kontrolu (istemci + sunucu).
import { isVideoDurationOk, VIDEO_MIN_SEC, VIDEO_MAX_SEC } from "@/lib/etsy/limits";
import { IMAGE_MIME_TYPES, MAX_FIXED_PHOTOS, MAX_MEDIA_BYTES, VIDEO_MIME_TYPES } from "./types";

export type PickedKind = "photo" | "video" | "image" | "rejected";

/** photo: sabit foto adayi (WebP degil) | video | image: bos mockup adayi (WebP olabilir) | rejected */
export function classifyPicked(mimeType: string, sizeBytes?: number): { kind: PickedKind; reason?: string } {
  if (sizeBytes !== undefined && sizeBytes > MAX_MEDIA_BYTES) return { kind: "rejected", reason: "File exceeds 100 MB." };
  if ((VIDEO_MIME_TYPES as readonly string[]).includes(mimeType)) return { kind: "video" };
  if ((IMAGE_MIME_TYPES as readonly string[]).includes(mimeType)) return { kind: mimeType === "image/webp" ? "image" : "photo" };
  return { kind: "rejected", reason: "Unsupported file type." };
}

export type MediaLimitInput = { photos: number; hasVideo: boolean };

/** Eklenecek foto/video sayisi limitlere uyuyor mu? Hata metni ya da null. */
export function checkMediaLimits(cur: MediaLimitInput, add: { photos: number; videos: number }): string | null {
  if (add.videos > 1) return "Etsy accepts one video per listing.";
  if (add.videos === 1 && cur.hasVideo) return "Remove the existing profile video first.";
  if (cur.photos + add.photos > MAX_FIXED_PHOTOS) return `Up to ${MAX_FIXED_PHOTOS} fixed photos allowed (${cur.photos} currently).`;
  return null;
}

/** Video suresi biliniyorsa Etsy kuralina bakar; bilinmiyorsa (Drive henuz islemedi) null + uyari icin false doner. */
export function checkPickedVideoDuration(durationSec: number | null): { error: string | null; unknown: boolean } {
  if (durationSec === null) return { error: null, unknown: true };
  return { error: isVideoDurationOk(durationSec) ? null : `Etsy requires videos to be ${VIDEO_MIN_SEC}–${VIDEO_MAX_SEC} seconds long.`, unknown: false };
}
