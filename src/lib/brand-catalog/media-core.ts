// Model sabit gorselleri: SAF yardimcilar (istemci ve sunucu).

export const MODEL_MEDIA_MIME = ["image/png", "image/jpeg", "image/webp"] as const;
export const MAX_MODEL_MEDIA = 10;
export const MAX_MODEL_MEDIA_BYTES = 20 * 1024 * 1024;
export const MAX_MEDIA_TITLE = 60;

/** Uygulamada uretilen chart turleri. */
export const CHART_KINDS = ["size", "color", "care", "order", "details"] as const;
export type ChartKind = (typeof CHART_KINDS)[number];
export const isChartKind = (v: unknown): v is ChartKind => typeof v === "string" && (CHART_KINDS as readonly string[]).includes(v);

export type ModelMediaDTO = {
  id: string;
  title: string;
  fileName: string;
  source: "upload" | "chart";
  chartKind: ChartKind | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  include: boolean;
  status: "pending" | "uploaded" | "failed";
  rank: number;
};

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** "Comfort Colors 1717 · Size Chart" -> "comfort-colors-1717-size-chart" (ASCII, Turkce harfler cevrilir). */
export function slugify(raw: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u", Ç: "c", Ğ: "g", Ö: "o", Ş: "s", Ü: "u" };
  return raw
    .replace(/[çğıİöşüÇĞÖŞÜ]/g, (c) => map[c] ?? c)
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/**
 * Dosya adi kullanicinin verdigi addan: "<marka>-<kod>-<ad>.<uzanti>"; bossa "photo". Ayni ad varsa -2, -3 eklenir.
 * Ornek: Comfort Colors + 1717 + "Size Chart" -> comfort-colors-1717-size-chart.png
 */
export function mediaFileName(prefix: string, title: string, mimeType: string, taken: readonly string[]): string {
  const ext = EXT[mimeType] ?? "png";
  const base = [slugify(prefix), slugify(title) || "photo"].filter(Boolean).join("-").slice(0, 100);
  const used = new Set(taken.map((t) => t.toLowerCase()));
  let name = `${base}.${ext}`;
  for (let i = 2; used.has(name); i++) name = `${base}-${i}.${ext}`;
  return name;
}

export const cleanTitle = (raw: string): string => raw.trim().replace(/\s+/g, " ").slice(0, MAX_MEDIA_TITLE);
