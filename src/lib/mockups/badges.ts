// Mockup etiketleri (filigran): uretilen mockup'in ustune renk adi ve "Made in USA", "Fast Shipping" gibi kisa yazilar.
// SAF modul: ayar dogrulama + tuvale cizim (tarayicide mockup uretimi ve ayar onizlemesi ayni fonksiyonu kullanir).

export const MOCKUP_BADGES_KEY = "mockup_badges";
export const BADGE_POSITIONS = ["top-left", "top-right", "bottom-left", "bottom-right", "bottom"] as const;
export type BadgePosition = (typeof BADGE_POSITIONS)[number];
export const BADGE_THEMES = ["dark", "light", "accent"] as const;
export type BadgeTheme = (typeof BADGE_THEMES)[number];
export const MAX_BADGE_TEXTS = 4;
export const MAX_BADGE_TEXT = 28;

export type MockupBadges = {
  enabled: boolean;
  /** Renk adi (mockup'in rengi) */
  showColor: boolean;
  colorPosition: BadgePosition;
  /** Sabit yazilar: "Made in USA", "Fast Shipping"... */
  texts: string[];
  textsPosition: BadgePosition;
  theme: BadgeTheme;
  /** Vurgu rengi (theme = accent) */
  accent: string;
  /** 0.6 - 1.6 */
  scale: number;
};

export const DEFAULT_BADGES: MockupBadges = {
  // Kullanici istedigi icin varsayilan acik; Ayarlar > Mockup etiketleri'nden kapatilir
  enabled: true,
  showColor: true,
  colorPosition: "top-left",
  texts: ["Made in USA", "Fast Shipping"],
  textsPosition: "bottom",
  theme: "dark",
  accent: "#E0703A",
  scale: 1,
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d);

/** Kayitli/gelen degeri guvenli ayara cevirir (bozuk alan varsayilana duser). */
export function sanitizeBadges(raw: unknown): MockupBadges {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const texts = Array.isArray(o.texts) ? o.texts.filter((x): x is string => typeof x === "string").map((x) => x.trim().slice(0, MAX_BADGE_TEXT)).filter(Boolean).slice(0, MAX_BADGE_TEXTS) : DEFAULT_BADGES.texts;
  const scale = typeof o.scale === "number" && Number.isFinite(o.scale) ? Math.min(1.6, Math.max(0.6, o.scale)) : DEFAULT_BADGES.scale;
  return {
    enabled: o.enabled === undefined ? DEFAULT_BADGES.enabled : o.enabled === true,
    showColor: o.showColor === undefined ? DEFAULT_BADGES.showColor : o.showColor === true,
    colorPosition: oneOf(BADGE_POSITIONS, o.colorPosition, DEFAULT_BADGES.colorPosition),
    texts,
    textsPosition: oneOf(BADGE_POSITIONS, o.textsPosition, DEFAULT_BADGES.textsPosition),
    theme: oneOf(BADGE_THEMES, o.theme, DEFAULT_BADGES.theme),
    accent: typeof o.accent === "string" && HEX.test(o.accent) ? o.accent : DEFAULT_BADGES.accent,
    scale,
  };
}

export function parseBadges(json: string | null | undefined): MockupBadges {
  try {
    return sanitizeBadges(json ? JSON.parse(json) : null);
  } catch {
    return { ...DEFAULT_BADGES };
  }
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const FONT = "600 {px}px Inter, 'Helvetica Neue', Arial, sans-serif";

function themeColors(b: MockupBadges): { bg: string; fg: string } {
  if (b.theme === "light") return { bg: "rgba(255,255,255,0.9)", fg: "#111111" };
  if (b.theme === "accent") return { bg: b.accent, fg: "#FFFFFF" };
  return { bg: "rgba(17,17,17,0.78)", fg: "#FFFFFF" };
}

/** Bir grup etiketi (yan yana; sigmazsa alt alta) verilen konuma cizer. */
function drawGroup(ctx: Ctx, w: number, h: number, labels: string[], pos: BadgePosition, b: MockupBadges): void {
  if (labels.length === 0) return;
  const base = Math.min(w, h);
  const px = Math.round(base * 0.034 * b.scale);
  const padX = px * 0.8;
  const padY = px * 0.45;
  const gap = px * 0.45;
  const margin = base * 0.035;
  const pillH = px + padY * 2;
  ctx.save();
  ctx.font = FONT.replace("{px}", String(px));
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const widths = labels.map((l) => ctx.measureText(l).width + padX * 2);
  const rowW = widths.reduce((a, x) => a + x, 0) + gap * (labels.length - 1);
  // Yan yana sigmazsa alt alta
  const stacked = rowW > w - margin * 2;
  const blockW = stacked ? Math.max(...widths) : rowW;
  const blockH = stacked ? pillH * labels.length + gap * (labels.length - 1) : pillH;
  const left = pos === "top-left" || pos === "bottom-left" ? margin : pos === "bottom" ? (w - blockW) / 2 : w - margin - blockW;
  const top = pos.startsWith("top") ? margin : h - margin - blockH;
  const { bg, fg } = themeColors(b);
  let x = left;
  let y = top;
  labels.forEach((label, i) => {
    const pw = widths[i];
    // Alt alta dizilende her etiket blok icinde konuma gore hizalanir
    const px0 = stacked ? (pos.endsWith("right") ? left + blockW - pw : pos === "bottom" ? left + (blockW - pw) / 2 : left) : x;
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.roundRect(px0, y, pw, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.fillText(label, px0 + padX, y + pillH / 2);
    if (stacked) y += pillH + gap;
    else x += pw + gap;
  });
  ctx.restore();
}

/**
 * Etiketleri tuvale cizer. `colorName` bos ise (ornegin renk chart'i) renk etiketi cizilmez.
 * Renk ve yazilar ayni konumdaysa tek grupta (once renk) cizilir.
 */
export function drawBadges(ctx: Ctx, w: number, h: number, b: MockupBadges, colorName: string | null): void {
  if (!b.enabled) return;
  const color = b.showColor && colorName ? [colorName] : [];
  if (color.length && b.colorPosition === b.textsPosition) {
    drawGroup(ctx, w, h, [...color, ...b.texts], b.textsPosition, b);
    return;
  }
  drawGroup(ctx, w, h, color, b.colorPosition, b);
  drawGroup(ctx, w, h, b.texts, b.textsPosition, b);
}
