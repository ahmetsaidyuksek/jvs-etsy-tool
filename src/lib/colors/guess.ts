// Renk adindan renk tahmini: once bilinen marka renk adi (tam eslesme), sonra addaki genel renk sozcugu (en uzun eslesen).
// Ton (acik/koyu) hex parlakligindan onerilir. Saf; istemci ve sunucuda kullanilir.
import { KNOWN_COLORS } from "./known-colors";

export const HEX_RE = /^#[0-9a-f]{6}$/i;

/** Ad anahtari: kucuk harf, sade bosluk, "hthr" = "heather", "grey" = "gray". */
export const colorNameKey = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/[_\-/]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\bhthr\b/g, "heather")
    .replace(/\bgrey\b/g, "gray");

/** Genel renk sozcukleri (Ingilizce + Turkce). Cok sozcuklu olanlar once denenir. */
const GENERIC: readonly (readonly [string, string])[] = [
  ["sport gray", "#9B9B9B"],
  ["dark heather", "#454B4F"],
  ["heather gray", "#B4B4B4"],
  ["light blue", "#A9C9E8"],
  ["baby blue", "#A7C7E7"],
  ["sky blue", "#87CEEB"],
  ["royal blue", "#2E4FA3"],
  ["navy blue", "#1F2A44"],
  ["light pink", "#F8C8D8"],
  ["hot pink", "#FF5FA2"],
  ["forest green", "#2C4A35"],
  ["military green", "#5B6142"],
  ["kelly green", "#14954B"],
  ["irish green", "#1A9A54"],
  ["dark chocolate", "#3D2B25"],
  ["off white", "#F4F1E8"],
  ["black", "#1D1D1F"],
  ["white", "#FFFFFF"],
  ["ivory", "#F5F0E1"],
  ["cream", "#F3E9D2"],
  ["natural", "#EFE6D2"],
  ["sand", "#D8C8A8"],
  ["tan", "#C8A97E"],
  ["khaki", "#BAAA90"],
  ["beige", "#E3D3B5"],
  ["brown", "#6B4A35"],
  ["chocolate", "#4A3328"],
  ["espresso", "#4B3A33"],
  ["coffee", "#6F4E37"],
  ["mocha", "#8A6A55"],
  ["gray", "#9A9A9A"],
  ["charcoal", "#43464B"],
  ["ash", "#D3D4D3"],
  ["silver", "#C0C0C0"],
  ["pepper", "#4A4149"],
  ["graphite", "#4B4E52"],
  ["navy", "#262E4A"],
  ["blue", "#3B6BB5"],
  ["denim", "#4C5572"],
  ["indigo", "#3F4A8A"],
  ["teal", "#2A8C8C"],
  ["turquoise", "#3CC4C4"],
  ["aqua", "#5ED0D5"],
  ["cyan", "#33C1D6"],
  ["sapphire", "#2C7FB8"],
  ["green", "#3E8E5A"],
  ["olive", "#6E6B3E"],
  ["sage", "#A3B18A"],
  ["mint", "#A8E0C8"],
  ["moss", "#64705A"],
  ["emerald", "#357C7D"],
  ["lime", "#B5D94A"],
  ["hunter", "#355E3B"],
  ["red", "#C4262E"],
  ["cardinal", "#8C1D2C"],
  ["maroon", "#5E1F2B"],
  ["burgundy", "#6D1F33"],
  ["wine", "#722F37"],
  ["crimson", "#BC3F58"],
  ["cherry", "#A4243B"],
  ["brick", "#A93F3E"],
  ["rust", "#A4532B"],
  ["orange", "#F28C38"],
  ["coral", "#F27F6B"],
  ["salmon", "#F4A08A"],
  ["peach", "#F6C3A6"],
  ["terracotta", "#D17A5F"],
  ["yellow", "#F5D547"],
  ["gold", "#E2A42B"],
  ["mustard", "#D9A93F"],
  ["butter", "#F7E195"],
  ["lemon", "#F3EE7A"],
  ["pink", "#F4A6C1"],
  ["blossom", "#FBD3E5"],
  ["rose", "#E8A0AE"],
  ["fuchsia", "#D63C8F"],
  ["magenta", "#C23B8F"],
  ["berry", "#9C598A"],
  ["purple", "#6B4C9A"],
  ["violet", "#7E72BF"],
  ["lavender", "#C3B1E1"],
  ["lilac", "#C8A2C8"],
  ["orchid", "#B57EDC"],
  ["plum", "#6E3B5E"],
  ["grape", "#605487"],
  // Turkce
  ["siyah", "#1D1D1F"],
  ["beyaz", "#FFFFFF"],
  ["krem", "#F3E9D2"],
  ["gri", "#9A9A9A"],
  ["füme", "#43464B"],
  ["lacivert", "#262E4A"],
  ["mavi", "#3B6BB5"],
  ["yeşil", "#3E8E5A"],
  ["haki", "#6E6B3E"],
  ["kırmızı", "#C4262E"],
  ["bordo", "#6D1F33"],
  ["turuncu", "#F28C38"],
  ["sarı", "#F5D547"],
  ["hardal", "#D9A93F"],
  ["pembe", "#F4A6C1"],
  ["mor", "#6B4C9A"],
  ["lila", "#C8A2C8"],
  ["kahverengi", "#6B4A35"],
  ["kahve", "#6F4E37"],
  ["bej", "#E3D3B5"],
];

let known: Map<string, string> | null = null;
function knownMap(): Map<string, string> {
  if (!known) known = new Map(KNOWN_COLORS.map(([n, h]) => [colorNameKey(n), h]));
  return known;
}

const GENERIC_SORTED = [...GENERIC].map(([w, h]) => [colorNameKey(w), h] as const).sort((a, b) => b[0].length - a[0].length);

export type ColorGuess = { hex: string; source: "known" | "word" };

/** Ada gore tahmini renk; bulunamazsa null. */
export function guessColor(name: string): ColorGuess | null {
  const key = colorNameKey(name);
  if (!key) return null;
  const exact = knownMap().get(key);
  if (exact) return { hex: exact.toUpperCase(), source: "known" };
  const padded = ` ${key} `;
  for (const [word, hex] of GENERIC_SORTED) {
    if (padded.includes(` ${word} `)) return { hex: hex.toUpperCase(), source: "word" };
  }
  // "heather" tek basina gri tonudur
  if (padded.includes(" heather ")) return { hex: "#B4B4B4", source: "word" };
  return null;
}

export const guessColorHex = (name: string): string | null => guessColor(name)?.hex ?? null;

/** Goreli parlaklik (0-1, WCAG). */
export function luminance(hex: string): number {
  if (!HEX_RE.test(hex)) return 1;
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Hex'ten onerilen giysi tonu: koyu giysiye acik murekkep gerekir. */
export const shadeForHex = (hex: string): "light" | "dark" => (luminance(hex) < 0.22 ? "dark" : "light");

/** Kayitli hex varsa o, yoksa addan tahmin. */
export const resolveColorHex = (name: string, hex?: string | null): string | null => (hex && HEX_RE.test(hex) ? hex.toUpperCase() : guessColorHex(name));
