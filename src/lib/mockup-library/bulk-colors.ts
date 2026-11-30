// Toplu renk ekleme (saf): satir basina bir renk. "Ad, #hex, acik/koyu" (virgul, sekme, | ya da ; ile).
// Renk kodu ve ton istege baglidir; ton yazilmazsa renk kodunun parlakligindan tahmin edilir (yoksa acik).
import { colorKey, colorNameError, type Shade } from "./types";

export type BulkColorRow = { name: string; hex: string | null; shade: Shade; shadeGiven: boolean };
export type BulkColorParse = { rows: BulkColorRow[]; invalid: string[]; duplicates: string[] };

const HEX = /^#?([0-9a-f]{6})$/i;
const LIGHT = /^(light|açık|acik|hell|l)$/i;
const DARK = /^(dark|koyu|dunkel|d)$/i;

/** Algilanan parlaklik (0-1); 0.6 ustu acik zemin sayilir. */
export function hexLightness(hex: string): number {
  const n = parseInt(hex.replace("#", ""), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export function parseColorLines(text: string): BulkColorParse {
  const rows: BulkColorRow[] = [];
  const invalid: string[] = [];
  const duplicates: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line
      .split(/[,\t|;]/)
      .map((p) => p.trim())
      .filter(Boolean);
    let hex: string | null = null;
    let shade: Shade | null = null;
    const nameParts: string[] = [];
    for (const p of parts) {
      const h = HEX.exec(p);
      if (h && !hex) hex = `#${h[1].toUpperCase()}`;
      else if (LIGHT.test(p) && !shade) shade = "light";
      else if (DARK.test(p) && !shade) shade = "dark";
      else nameParts.push(p);
    }
    const name = nameParts.join(" ").replace(/\s+/g, " ").trim();
    if (!name || colorNameError(name)) {
      invalid.push(line);
      continue;
    }
    const key = colorKey(name);
    if (seen.has(key)) {
      duplicates.push(name);
      continue;
    }
    seen.add(key);
    rows.push({ name, hex, shade: shade ?? (hex && hexLightness(hex) < 0.6 ? "dark" : "light"), shadeGiven: shade !== null });
  }
  return { rows, invalid, duplicates };
}
