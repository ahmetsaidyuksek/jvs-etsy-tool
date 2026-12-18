// Tarayici tarafi dosya okuma yardimcilari (yalnizca istemcide calisir): MIME tahmini, gorsel boyutu, video suresi.
import {
  IMAGE_MIME_TYPES,
  MAX_MEDIA_BYTES,
  VIDEO_MIME_TYPES,
  VIDEO_MAX_SEC,
  VIDEO_MIN_SEC,
  isVideoDurationOk,
} from "./types";

const EXT_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

/** Tarayici `type` vermezse uzantidan tahmin eder. */
export function guessMime(file: File): string {
  if (file.type) return file.type;
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1]?.toLowerCase() ?? "";
  return EXT_MIME[ext] ?? "";
}

/** Dosya turu/boyutu uygun degilse Turkce hata, uygunsa null. */
export function checkFile(file: File, kind: "image" | "video"): string | null {
  const mime = guessMime(file);
  const allowed: readonly string[] = kind === "video" ? VIDEO_MIME_TYPES : IMAGE_MIME_TYPES;
  if (!allowed.includes(mime)) {
    return kind === "video" ? `${file.name}: select an MP4 or MOV video.` : `${file.name}: select a PNG, JPEG or WebP image.`;
  }
  if (file.size <= 0) return `${file.name}: empty file.`;
  if (file.size > MAX_MEDIA_BYTES) return `${file.name}: file exceeds 100 MB.`;
  return null;
}

export function readImageSize(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`${file.name}: unreadable image.`));
    };
    img.src = url;
  });
}

/** `<video>` meta verisinden sure ve boyut. Etsy 5-15 sn disini reddeder (kontrol cagirana aittir; bkz. `checkVideoDuration`). */
export function readVideoMeta(file: File): Promise<{ durationSec: number; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    const done = () => {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };
    video.onloadedmetadata = () => {
      const meta = { durationSec: video.duration, width: video.videoWidth, height: video.videoHeight };
      done();
      if (!Number.isFinite(meta.durationSec)) reject(new Error(`${file.name}: unknown video duration.`));
      else resolve(meta);
    };
    video.onerror = () => {
      done();
      reject(new Error(`${file.name}: video unreadable or unsupported by this browser.`));
    };
    video.src = url;
  });
}

export function checkVideoDuration(sec: number): string | null {
  return isVideoDurationOk(sec)
    ? null
    : `Video length: ${Math.round(sec * 10) / 10} seconds. Etsy accepts ${VIDEO_MIN_SEC}–${VIDEO_MAX_SEC} seconds.`;
}

export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/** Kart / liste onizlemesi (dusuk kalite, hizli); acilan editor ve mockup uretimi tam boyu kullanir. */
export const PREVIEW_PX = 300;
export const mediaThumbUrl = (id: string, size = PREVIEW_PX): string => `/api/drive/thumbnail/media/${encodeURIComponent(id)}?size=${size}`;

/** Etsy'ye yalnizca jpg/png gitsin diye: WebP gorseli tarayicida JPEG'e (kalite 0.92) cevirir. Digerlerini aynen dondurur. */
export async function convertWebpToJpeg(file: File): Promise<File> {
  if (guessMime(file) !== "image/webp") return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`${file.name}: unreadable image.`));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error(`${file.name}: JPEG conversion failed.`);
    // JPEG saydamlik tasimaz: beyaz zemin
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) throw new Error(`${file.name}: JPEG conversion failed.`);
    return new File([blob], file.name.replace(/\.webp$/i, "") + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
  } finally {
    URL.revokeObjectURL(url);
  }
}
