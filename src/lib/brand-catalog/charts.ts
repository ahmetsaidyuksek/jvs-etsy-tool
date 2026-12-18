// Chart gorselleri: tarayicida 2D canvas ile (ucretsiz). Size chart, color chart, bakim, siparis adimlari, urun detaylari.
// YALNIZCA istemci. Genislik 2000 px; oran 1:1, 4:5 ya da 3:4. Yazi tipi, renkler, arka plan, logo, magaza adi, filigran,
// olcu cizimi ve yerlesim ayarlanir.
import type { ChartKind } from "./media-core";

export const CHART_W = 2000;
/** Geriye uyum: kare cikti boyutu */
export const CHART_SIZE = CHART_W;

export type ChartTheme = "light" | "dark" | "warm";
export type ChartUnit = "in" | "cm" | "both";
export type ChartRatio = "1:1" | "4:5" | "3:4";
export type SwatchShape = "square" | "circle" | "tee";
export const CARE_ITEMS = ["washCold", "insideOut", "noBleach", "tumbleLow", "hangDry", "ironLow", "noIronPrint", "noDryClean"] as const;
export type CareItem = (typeof CARE_ITEMS)[number];

export type ChartData = {
  brand: string;
  code: string;
  name: string;
  sizes: string[];
  sizeChart: Record<string, { width: number; length: number; sleeve: number }>;
  colors: { name: string; hex: string | null }[];
  /** Renk tablosunun altinda gosterilecek bedenler (bos = satir yok) */
  colorSizes?: string[];
};

export type ChartPalette = { bg: string; text: string; muted: string; headBg: string; headText: string; row: string; line: string; accent: string };

export const PALETTES: Record<string, ChartPalette> = {
  light: { bg: "#FFFFFF", text: "#1D1D1F", muted: "#6B6B70", headBg: "#E0703A", headText: "#FFFFFF", row: "#F4F4F6", line: "#E2E2E6", accent: "#E0703A" },
  dark: { bg: "#17171A", text: "#F5F5F7", muted: "#A1A1A8", headBg: "#E0703A", headText: "#FFFFFF", row: "#232328", line: "#34343A", accent: "#E0703A" },
  warm: { bg: "#FBF6EE", text: "#2B2420", muted: "#7A6E64", headBg: "#B5653A", headText: "#FFFFFF", row: "#F2E9DC", line: "#E3D6C4", accent: "#B5653A" },
  sage: { bg: "#F3F5EF", text: "#26302A", muted: "#6C7A70", headBg: "#6F8F72", headText: "#FFFFFF", row: "#E6ECE2", line: "#D3DCCF", accent: "#6F8F72" },
  navy: { bg: "#FFFFFF", text: "#14213D", muted: "#5C6B88", headBg: "#14213D", headText: "#FFFFFF", row: "#EEF1F7", line: "#D8DEEA", accent: "#FCA311" },
  blush: { bg: "#FFF5F5", text: "#4A2C2C", muted: "#9B7272", headBg: "#E8A0A0", headText: "#4A2C2C", row: "#FBE6E6", line: "#F1D0D0", accent: "#D97B7B" },
  mono: { bg: "#FFFFFF", text: "#000000", muted: "#555555", headBg: "#000000", headText: "#FFFFFF", row: "#F2F2F2", line: "#DDDDDD", accent: "#000000" },
};

export type ChartOptions = {
  title: string;
  subtitle: string;
  footer: string;
  /** Eski secim; palette yoksa bundan */
  theme: ChartTheme;
  accent: string;
  unit: ChartUnit;
  showSleeve: boolean;
  care: CareItem[];
  careLabels: Record<CareItem, string>;
  /** siparis adimlari / urun detaylari: satir basina bir madde */
  lines: string[];
  // --- ozellestirme (hepsi istege bagli) ---
  palette?: ChartPalette;
  titleFont?: string;
  bodyFont?: string;
  /** 0.7 - 1.5 */
  titleScale?: number;
  bodyScale?: number;
  bold?: boolean;
  radius?: number;
  border?: boolean;
  ratio?: ChartRatio;
  bgImage?: CanvasImageSource | null;
  /** 0 - 1: arka plan gorselinin ustune bg rengi ortusu */
  bgOverlay?: number;
  logo?: CanvasImageSource | null;
  logoPos?: "top" | "bottom";
  shopName?: string;
  slogan?: string;
  watermark?: boolean;
  /** Beden tablosu: giysi silueti uzerinde olcu oklari */
  diagram?: boolean;
  /** Cizimdeki giysi turu (modelin turunden) */
  garment?: DiagramKind;
  /** Cocuk/bebek modelinde cizim etiketi (YOUTH / BABY) */
  ageBadge?: string;
  /** Renk tablosu */
  swatch?: SwatchShape;
  /** Renk tablosu: her rengin ustune cizilen tasarim (musteri tasarimin o renkte nasil durdugunu gorur) */
  design?: CanvasImageSource | null;
  /** Tasarim boyutu (0.5 - 1.5; 1 = gogus alanini doldurur) */
  designScale?: number;
  columns?: number;
};

const SANS = "Inter, 'Helvetica Neue', Arial, sans-serif";
const fmtNum = (v: number) => String(Math.round(v * 100) / 100);
const cm = (v: number) => String(Math.round(v * 2.54 * 10) / 10);
export const ratioHeight = (r: ChartRatio | undefined): number => (r === "4:5" ? 2500 : r === "3:4" ? 2667 : 2000);

type Ctx = CanvasRenderingContext2D;
type Env = { ctx: Ctx; o: ChartOptions; p: ChartPalette; W: number; H: number; tf: string; bf: string; ts: number; bs: number; weight: number; boxes: DesignBox[] };
/** Renk tablosunda her rengin tasarim alani (piksel); bos mockup baski kutulari bundan olusur. */
export type DesignBox = { x: number; y: number; w: number; h: number; color: string };

function rr(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, r));
}

/** Metni verilen genislige sigacak kadar kucultur; doner: kullanilan boyut. */
function fit(ctx: Ctx, text: string, maxW: number, size: number, weight: number, font: string, min = 16): number {
  let s = size;
  ctx.font = `${weight} ${s}px ${font}`;
  while (s > min && ctx.measureText(text).width > maxW) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${font}`;
  }
  return s;
}

const fontStack = (f: string | undefined) => (f ? `'${f}', ${SANS}` : SANS);

/** Gorseli kutuya "contain" cizer. */
function drawContain(ctx: Ctx, img: CanvasImageSource, x: number, y: number, w: number, h: number) {
  const iw = (img as { width: number }).width || 1;
  const ih = (img as { height: number }).height || 1;
  const k = Math.min(w / iw, h / ih);
  ctx.drawImage(img, x + (w - iw * k) / 2, y + (h - ih * k) / 2, iw * k, ih * k);
}
/** Gorseli tuvali kaplayacak sekilde ("cover") cizer. */
function drawCover(ctx: Ctx, img: CanvasImageSource, W: number, H: number) {
  const iw = (img as { width: number }).width || 1;
  const ih = (img as { height: number }).height || 1;
  const k = Math.max(W / iw, H / ih);
  ctx.drawImage(img, (W - iw * k) / 2, (H - ih * k) / 2, iw * k, ih * k);
}

/** Arka plan, ust bant, logo, baslik; doner: icerigin basladigi y. */
function header(e: Env): number {
  const { ctx, o, p, W, H } = e;
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, W, H);
  if (o.bgImage) {
    drawCover(ctx, o.bgImage, W, H);
    ctx.globalAlpha = o.bgOverlay ?? 0.8;
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  if (o.border) {
    ctx.strokeStyle = p.accent;
    ctx.lineWidth = 16;
    rr(ctx, 40, 40, W - 80, H - 80, (o.radius ?? 24) + 16);
    ctx.stroke();
  } else {
    ctx.fillStyle = p.accent;
    ctx.fillRect(0, 0, W, 18);
  }
  let y = 120;
  if (o.logo && (o.logoPos ?? "top") === "top") {
    drawContain(ctx, o.logo, W / 2 - 220, y, 440, 150);
    y += 190;
  } else if (o.shopName?.trim() && (o.logoPos ?? "top") === "top") {
    ctx.textAlign = "center";
    ctx.fillStyle = p.accent;
    fit(ctx, o.shopName.toUpperCase(), W - 300, 46 * e.bs, 700, e.bf);
    ctx.fillText(o.shopName.toUpperCase(), W / 2, y + 40);
    y += 80;
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = p.text;
  const tsz = fit(ctx, o.title, W - 220, 120 * e.ts, e.weight + 100 > 900 ? 900 : e.weight + 100, e.tf);
  ctx.fillText(o.title, W / 2, y + tsz);
  y += tsz + 20;
  if (o.subtitle.trim()) {
    ctx.fillStyle = p.muted;
    const ssz = fit(ctx, o.subtitle, W - 260, 52 * e.bs, 500, e.bf);
    ctx.fillText(o.subtitle, W / 2, y + ssz);
    y += ssz + 10;
  }
  return y + 70;
}

/** Alt bolge yuksekligi (alt not + logo/magaza/slogan) */
function bottomSpace(o: ChartOptions): number {
  let h = 90;
  if (o.footer.trim()) h += 60;
  if ((o.logoPos === "bottom" && (o.logo || o.shopName?.trim())) || o.slogan?.trim()) h += 120;
  return h;
}

function footer(e: Env) {
  const { ctx, o, p, W, H } = e;
  let y = H - 80;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  if (o.slogan?.trim()) {
    ctx.fillStyle = p.accent;
    fit(ctx, o.slogan, W - 300, 44 * e.bs, 600, e.tf);
    ctx.fillText(o.slogan, W / 2, y);
    y -= 70;
  }
  if (o.logoPos === "bottom") {
    if (o.logo) {
      drawContain(ctx, o.logo, W / 2 - 180, y - 110, 360, 110);
      y -= 130;
    } else if (o.shopName?.trim()) {
      ctx.fillStyle = p.accent;
      fit(ctx, o.shopName.toUpperCase(), W - 300, 44 * e.bs, 700, e.bf);
      ctx.fillText(o.shopName.toUpperCase(), W / 2, y);
      y -= 70;
    }
  }
  if (o.footer.trim()) {
    ctx.fillStyle = p.muted;
    fit(ctx, o.footer, W - 220, 40 * e.bs, 500, e.bf);
    ctx.fillText(o.footer, W / 2, y);
  }
  if (o.watermark && o.shopName?.trim()) {
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = p.text;
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 7);
    fit(ctx, o.shopName.toUpperCase(), W * 1.1, 220, 900, e.tf);
    ctx.fillText(o.shopName.toUpperCase(), 0, 0);
    ctx.restore();
  }
}

/** Beden tablosu cizimi: giysi turu (kisa kol, uzun kol, sweatshirt, hoodie, sort). */
export type DiagramKind = "tee" | "long" | "sweat" | "hoodie" | "shorts";
/** Modelin turu/adindan cizim turu. */
export function diagramKindOf(kind: string, name = ""): DiagramKind {
  const s = `${kind} ${name}`.toLowerCase();
  if (/\bshorts?\b|şort|jogger|pant|pantolon/.test(s) && !/short[ -]sleeve/.test(s)) return "shorts";
  if (/hood|kapüşon/.test(s)) return "hoodie";
  if (/sweat|crewneck|crew neck/.test(s)) return "sweat";
  if (/long[ -]sleeve|longsleeve|uzun kol/.test(s)) return "long";
  return "tee";
}

const TEE_PTS: [number, number][] = [[0.36, 0.06], [0.14, 0.17], [0.03, 0.38], [0.18, 0.45], [0.25, 0.33], [0.25, 0.92], [0.75, 0.92], [0.75, 0.33], [0.82, 0.45], [0.97, 0.38], [0.86, 0.17], [0.64, 0.06]];
const LONG_PTS: [number, number][] = [[0.36, 0.06], [0.15, 0.15], [0.05, 0.82], [0.15, 0.85], [0.25, 0.38], [0.25, 0.92], [0.75, 0.92], [0.75, 0.38], [0.85, 0.85], [0.95, 0.82], [0.85, 0.15], [0.64, 0.06]];
const SHORTS_PTS: [number, number][] = [[0.18, 0.12], [0.82, 0.12], [0.86, 0.8], [0.55, 0.83], [0.5, 0.42], [0.45, 0.83], [0.14, 0.8]];

/** Giysi silueti ve genislik / boy / kol oklari (olcu cizimi). Kol: center back (ense ortasi -> omuz -> kol ucu). */
function teeDiagram(ctx: Ctx, x: number, y: number, w: number, h: number, p: ChartPalette, labels: { width: string; length: string; sleeve: string | null }, font: string, kind: DiagramKind = "tee", badge = "") {
  const s = Math.min(w, h * 1.05);
  const ox = x + (w - s) / 2;
  const oy = y + (h - s * 0.95) / 2 + (kind === "hoodie" ? s * 0.04 : 0);
  const P = (px: number, py: number): [number, number] => [ox + px * s, oy + py * s];
  const shorts = kind === "shorts";
  const longSleeve = kind === "long" || kind === "sweat" || kind === "hoodie";
  ctx.save();
  ctx.lineJoin = "round";
  const outline = (fill = true) => {
    ctx.fillStyle = p.row;
    if (fill) ctx.fill();
    ctx.strokeStyle = p.muted;
    ctx.lineWidth = s * 0.006;
    ctx.stroke();
  };
  const line = (a: [number, number], b: [number, number]) => {
    ctx.beginPath();
    ctx.moveTo(...P(...a));
    ctx.lineTo(...P(...b));
    ctx.strokeStyle = p.muted;
    ctx.lineWidth = s * 0.004;
    ctx.stroke();
  };
  // Kapusonlu: kapusonu govdenin arkasinda
  if (kind === "hoodie") {
    ctx.beginPath();
    ctx.moveTo(...P(0.34, 0.08));
    ctx.bezierCurveTo(...P(0.33, -0.08), ...P(0.67, -0.08), ...P(0.66, 0.08));
    ctx.closePath();
    outline();
  }
  ctx.beginPath();
  const pts = shorts ? SHORTS_PTS : longSleeve ? LONG_PTS : TEE_PTS;
  ctx.moveTo(...P(...pts[0]));
  for (const q of pts.slice(1)) ctx.lineTo(...P(...q));
  if (!shorts) ctx.quadraticCurveTo(...P(0.5, 0.17), ...P(0.36, 0.06));
  ctx.closePath();
  outline();
  if (kind === "hoodie") {
    // kapusonun ici ve kanguru cep
    ctx.beginPath();
    ctx.moveTo(...P(0.39, 0.1));
    ctx.quadraticCurveTo(...P(0.5, -0.02), ...P(0.61, 0.1));
    ctx.strokeStyle = p.muted;
    ctx.lineWidth = s * 0.005;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(...P(0.34, 0.66));
    ctx.lineTo(...P(0.66, 0.66));
    ctx.lineTo(...P(0.7, 0.84));
    ctx.lineTo(...P(0.3, 0.84));
    ctx.closePath();
    ctx.stroke();
  }
  if (kind === "sweat" || kind === "hoodie") {
    // ribanalar: etek ve kol uclari
    line([0.25, 0.87], [0.75, 0.87]);
    line([0.06, 0.77], [0.16, 0.8]);
    line([0.84, 0.8], [0.94, 0.77]);
  }
  if (shorts) line([0.172, 0.2], [0.828, 0.2]);

  const arrow = (a: [number, number], b: [number, number], label: string, lx: number, ly: number, align: CanvasTextAlign = "center") => {
    ctx.strokeStyle = p.accent;
    ctx.fillStyle = p.accent;
    ctx.lineWidth = s * 0.008;
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.stroke();
    for (const [from, to] of [
      [a, b],
      [b, a],
    ] as [[number, number], [number, number]][]) {
      const ang = Math.atan2(to[1] - from[1], to[0] - from[0]);
      const hl = s * 0.035;
      ctx.beginPath();
      ctx.moveTo(...to);
      ctx.lineTo(to[0] - hl * Math.cos(ang - 0.45), to[1] - hl * Math.sin(ang - 0.45));
      ctx.lineTo(to[0] - hl * Math.cos(ang + 0.45), to[1] - hl * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = p.text;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.font = `700 ${Math.round(s * 0.045)}px ${font}`;
    ctx.fillText(label, lx, ly);
  };
  const pill = (text: string, cx: number, cy: number, strong = false) => {
    ctx.font = `${strong ? 800 : 600} ${Math.round(s * (strong ? 0.034 : 0.026))}px ${font}`;
    const tw = ctx.measureText(text).width + s * 0.03;
    const th = s * (strong ? 0.052 : 0.042);
    ctx.fillStyle = strong ? p.accent : p.bg;
    ctx.strokeStyle = strong ? p.accent : p.line;
    ctx.lineWidth = s * 0.003;
    ctx.beginPath();
    ctx.roundRect(cx - tw / 2, cy - th / 2, tw, th, th * 0.3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = strong ? "#FFFFFF" : p.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, cy);
  };

  if (shorts) {
    const wa = P(0.2, 0.3);
    const wb = P(0.8, 0.3);
    arrow(wa, wb, labels.width, (wa[0] + wb[0]) / 2, wa[1] - s * 0.05);
    const la = P(0.93, 0.12);
    const lb = P(0.93, 0.81);
    arrow(la, lb, labels.length, la[0] + s * 0.03, (la[1] + lb[1]) / 2, "left");
  } else {
    const wy = kind === "hoodie" ? 0.56 : 0.6;
    const wa = P(0.27, wy);
    const wb = P(0.73, wy);
    arrow(wa, wb, labels.width, (wa[0] + wb[0]) / 2, wa[1] - s * 0.05);
    // Boy oku solda: sag tarafta kol olcusu (center back) cizilir
    const la = P(0.38, 0.1);
    const lb = P(0.38, 0.9);
    arrow(la, lb, labels.length, la[0] - s * 0.09, (la[1] + lb[1]) / 2);
  }
  if (labels.sleeve && !shorts) {
    // Kol (center back): ense ortasindan omuz dikisi boyunca, kolun ust kenarindan kol ucuna noktali cizgi
    const cb = P(0.5, 0.115);
    const neck = P(0.655, 0.085);
    const sh = longSleeve ? P(0.855, 0.17) : P(0.865, 0.19);
    const cuff = longSleeve ? P(0.9, 0.83) : P(0.94, 0.37);
    ctx.strokeStyle = p.accent;
    ctx.fillStyle = p.accent;
    ctx.lineWidth = s * 0.008;
    ctx.setLineDash([s * 0.012, s * 0.012]);
    ctx.beginPath();
    ctx.moveTo(...cb);
    ctx.lineTo(...neck);
    ctx.lineTo(...sh);
    ctx.lineTo(...cuff);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(cb[0], cb[1], s * 0.014, 0, Math.PI * 2);
    ctx.fill();
    const ang = Math.atan2(cuff[1] - sh[1], cuff[0] - sh[0]);
    const hl = s * 0.035;
    ctx.beginPath();
    ctx.moveTo(...cuff);
    ctx.lineTo(cuff[0] - hl * Math.cos(ang - 0.45), cuff[1] - hl * Math.sin(ang - 0.45));
    ctx.lineTo(cuff[0] - hl * Math.cos(ang + 0.45), cuff[1] - hl * Math.sin(ang + 0.45));
    ctx.closePath();
    ctx.fill();
    pill("Center Back", cb[0], cb[1] + s * 0.045);
    pill("Cuff End", cuff[0] + s * 0.02, cuff[1] + s * 0.05);
    ctx.fillStyle = p.text;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `700 ${Math.round(s * 0.045)}px ${font}`;
    ctx.fillText(labels.sleeve, sh[0] + s * 0.035, sh[1] + (longSleeve ? s * 0.08 : -s * 0.02));
  }
  // Cocuk / bebek modeli: sol ustte etiket
  if (badge) pill(badge, ox + s * 0.08, oy + s * 0.02, true);
  ctx.restore();
}

function drawSize(e: Env, d: ChartData, top: number) {
  const { ctx, o, p, W, H } = e;
  const sizes = d.sizes.filter((s) => d.sizeChart[s]);
  const bottom = H - bottomSpace(o);
  let left = 120;
  let width = W - 240;
  if (o.diagram) {
    const dh = Math.min(560, (bottom - top) * 0.42);
    teeDiagram(ctx, left, top, width, dh, p, { width: o.garment === "shorts" ? "Waist" : "Width", length: "Length", sleeve: o.showSleeve ? "Sleeve" : null }, e.bf, o.garment ?? "tee", o.ageBadge ?? "");
    top += dh + 40;
  }
  const cols = ["Size", "Width", "Length", ...(o.showSleeve ? ["Sleeve"] : [])];
  const colW = width / cols.length;
  const rowH = Math.min(150, (bottom - top - 20) / (sizes.length + 1));
  const rad = o.radius ?? 24;
  ctx.fillStyle = p.headBg;
  rr(ctx, left, top, width, rowH, rad);
  ctx.fill();
  ctx.fillStyle = p.headText;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const unitLabel = o.unit === "in" ? "in" : o.unit === "cm" ? "cm" : "in / cm";
  cols.forEach((c, i) => {
    const label = i === 0 ? c : `${c} (${unitLabel})`;
    fit(ctx, label, colW - 30, Math.min(56, rowH * 0.42) * e.bs, 700, e.bf);
    ctx.fillText(label, left + colW * i + colW / 2, top + rowH / 2);
  });
  sizes.forEach((s, r) => {
    const y = top + rowH * (r + 1);
    if (r % 2 === 0) {
      ctx.fillStyle = p.row;
      ctx.fillRect(left, y, width, rowH);
    }
    const row = d.sizeChart[s];
    const vals = [row.width, row.length, ...(o.showSleeve ? [row.sleeve] : [])];
    const cells = [s, ...vals.map((v) => (o.unit === "in" ? fmtNum(v) : o.unit === "cm" ? cm(v) : `${fmtNum(v)} / ${cm(v)}`))];
    cells.forEach((txt, i) => {
      ctx.fillStyle = p.text;
      fit(ctx, txt, colW - 30, Math.min(58, rowH * 0.45) * e.bs, i === 0 ? 800 : e.weight, e.bf);
      ctx.fillText(txt, left + colW * i + colW / 2, y + rowH / 2);
    });
  });
  ctx.strokeStyle = p.line;
  ctx.lineWidth = 3;
  rr(ctx, left, top, width, rowH * (sizes.length + 1), rad);
  ctx.stroke();
  left = 0;
  width = 0;
}

/** Renk kutucugu: kare, daire ya da tisort silueti. */
function swatch(ctx: Ctx, shape: SwatchShape, x: number, y: number, s: number, fill: string, line: string, radius: number) {
  ctx.fillStyle = fill;
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(3, s * 0.02);
  if (shape === "circle") {
    ctx.beginPath();
    ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2);
  } else if (shape === "tee") {
    const P = (px: number, py: number): [number, number] => [x + px * s, y + py * s];
    ctx.beginPath();
    const pts: [number, number][] = [[0.36, 0.06], [0.14, 0.17], [0.03, 0.38], [0.18, 0.45], [0.25, 0.33], [0.25, 0.95], [0.75, 0.95], [0.75, 0.33], [0.82, 0.45], [0.97, 0.38], [0.86, 0.17], [0.64, 0.06]];
    ctx.moveTo(...P(...pts[0]));
    for (const q of pts.slice(1)) ctx.lineTo(...P(...q));
    ctx.quadraticCurveTo(...P(0.5, 0.17), ...P(0.36, 0.06));
    ctx.closePath();
  } else rr(ctx, x, y, s, s, Math.min(s * 0.3, radius));
  ctx.fill();
  ctx.stroke();
}

function drawColors(e: Env, d: ChartData, top: number) {
  const { ctx, o, p, W, H } = e;
  const n = d.colors.length;
  const sizeLine = (d.colorSizes ?? []).filter(Boolean).join("  ·  ");
  const bottom = H - bottomSpace(o) - (sizeLine ? 110 : 0);
  if (sizeLine) {
    const text = `Sizes: ${sizeLine}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = p.text;
    fit(ctx, text, W - 240, 48 * e.bs, e.weight + 100 > 900 ? 900 : e.weight + 100, e.bf, 18);
    ctx.fillText(text, W / 2, bottom + 75);
  }
  const left = 80;
  const areaW = W - 160;
  const areaH = bottom - top;
  // Renk adi yazisi (swatch'in altinda)
  const fontPx = (cellH: number) => Math.max(26, Math.min(54, cellH * 0.1)) * e.bs;
  type Spot = { cx: number; y: number; sw: number; cellW: number; font: number };
  const spots: Spot[] = [];
  if (n === 5 && !o.columns) {
    // 5 renk: zar dizilimi (4 kosede 1 ortada). Kosedekiler yatayda ortadakiyle cakismaz (3 sutun genisligi),
    // dikeyde ust ve alt sira ortadakiyle ust uste binebilir; swatch'lar olabildigince buyuk.
    const font = Math.max(30, Math.min(56, areaH * 0.04)) * e.bs;
    const label = font * 1.5;
    const sw = Math.max(60, Math.min(areaW / 3 - 20, areaH / 2 - label - 10));
    const colW = areaW / 3;
    const xs = [left + colW / 2, left + colW * 2.5, left + colW * 1.5, left + colW / 2, left + colW * 2.5];
    const ys = [top, top, top + (areaH - sw - label) / 2, bottom - sw - label, bottom - sw - label];
    for (let i = 0; i < 5; i++) spots.push({ cx: xs[i], y: ys[i], sw, cellW: colW, font });
  } else {
    const auto = n <= 2 ? n : n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : n <= 30 ? 5 : n <= 42 ? 6 : 7;
    const cols = Math.max(1, Math.min(10, o.columns || auto));
    const rows = Math.max(1, Math.ceil(n / cols));
    const cellW = areaW / cols;
    const cellH = areaH / rows;
    const font = fontPx(cellH);
    // Swatch hucreyi doldurur: alt yazi ve kucuk bosluk disinda kalan alan
    const sw = Math.max(40, Math.min(cellW * 0.9, cellH - font * 1.5 - 14));
    for (let i = 0; i < n; i++) spots.push({ cx: left + cellW * (i % cols) + cellW / 2, y: top + cellH * Math.floor(i / cols) + Math.max(0, (cellH - sw - font * 1.5 - 14) / 2), sw, cellW, font });
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  d.colors.forEach((c, i) => {
    const { cx, sw, cellW } = spots[i];
    const cy = spots[i].y - 10;
    swatch(ctx, o.swatch ?? "square", cx - sw / 2, cy + 10, sw, c.hex ?? "#CCCCCC", p.line, o.radius ?? 24);
    // Tasarim alani: tisortte gogus, kare/dairede orta. Tasarim varsa cizilir; bos mockup kutulari da buradan.
    const k = Math.min(1.5, Math.max(0.5, o.designScale ?? 1));
    const tee = (o.swatch ?? "square") === "tee";
    const bw = sw * (tee ? 0.44 : 0.62) * k;
    const bh = sw * (tee ? 0.48 : 0.62) * k;
    const bx = cx - bw / 2;
    const by = cy + 10 + (tee ? sw * 0.24 : (sw - bh) / 2);
    e.boxes.push({ x: bx, y: by, w: bw, h: bh, color: c.name });
    if (o.design) drawContain(ctx, o.design, bx, by, bw, bh);
    ctx.fillStyle = p.text;
    fit(ctx, c.name, cellW - 20, spots[i].font, e.weight, e.bf, 14);
    ctx.fillText(c.name, cx, cy + 10 + sw + spots[i].font * 1.15);
  });
}

/** Basit cizgi ikonlari (bakim talimati). */
function careIcon(ctx: Ctx, item: CareItem, x: number, y: number, s: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = s * 0.05;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const cross = () => {
    ctx.beginPath();
    ctx.moveTo(x + s * 0.12, y + s * 0.12);
    ctx.lineTo(x + s * 0.88, y + s * 0.88);
    ctx.moveTo(x + s * 0.88, y + s * 0.12);
    ctx.lineTo(x + s * 0.12, y + s * 0.88);
    ctx.stroke();
  };
  const dot = (cx: number, cy: number) => {
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.045, 0, Math.PI * 2);
    ctx.fill();
  };
  switch (item) {
    case "washCold": {
      ctx.beginPath();
      ctx.moveTo(x + s * 0.08, y + s * 0.3);
      ctx.lineTo(x + s * 0.2, y + s * 0.85);
      ctx.lineTo(x + s * 0.8, y + s * 0.85);
      ctx.lineTo(x + s * 0.92, y + s * 0.3);
      ctx.stroke();
      ctx.beginPath();
      for (let k = 0; k <= 4; k++) {
        const px = x + s * (0.1 + k * 0.2);
        const py = y + s * (k % 2 === 0 ? 0.3 : 0.22);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      dot(x + s * 0.5, y + s * 0.6);
      break;
    }
    case "insideOut": {
      ctx.beginPath();
      ctx.moveTo(x + s * 0.3, y + s * 0.15);
      ctx.lineTo(x + s * 0.1, y + s * 0.32);
      ctx.lineTo(x + s * 0.22, y + s * 0.45);
      ctx.lineTo(x + s * 0.28, y + s * 0.4);
      ctx.lineTo(x + s * 0.28, y + s * 0.88);
      ctx.lineTo(x + s * 0.72, y + s * 0.88);
      ctx.lineTo(x + s * 0.72, y + s * 0.4);
      ctx.lineTo(x + s * 0.78, y + s * 0.45);
      ctx.lineTo(x + s * 0.9, y + s * 0.32);
      ctx.lineTo(x + s * 0.7, y + s * 0.15);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.3, x + s * 0.3, y + s * 0.15);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y + s * 0.6, s * 0.12, Math.PI * 0.2, Math.PI * 1.7);
      ctx.stroke();
      break;
    }
    case "noBleach": {
      ctx.beginPath();
      ctx.moveTo(x + s * 0.5, y + s * 0.12);
      ctx.lineTo(x + s * 0.92, y + s * 0.85);
      ctx.lineTo(x + s * 0.08, y + s * 0.85);
      ctx.closePath();
      ctx.stroke();
      cross();
      break;
    }
    case "tumbleLow": {
      ctx.strokeRect(x + s * 0.12, y + s * 0.12, s * 0.76, s * 0.76);
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y + s * 0.5, s * 0.28, 0, Math.PI * 2);
      ctx.stroke();
      dot(x + s * 0.5, y + s * 0.5);
      break;
    }
    case "hangDry": {
      ctx.strokeRect(x + s * 0.12, y + s * 0.12, s * 0.76, s * 0.76);
      ctx.beginPath();
      ctx.moveTo(x + s * 0.12, y + s * 0.3);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.55, x + s * 0.88, y + s * 0.3);
      ctx.stroke();
      break;
    }
    case "ironLow":
    case "noIronPrint": {
      ctx.beginPath();
      ctx.moveTo(x + s * 0.12, y + s * 0.8);
      ctx.lineTo(x + s * 0.88, y + s * 0.8);
      ctx.lineTo(x + s * 0.88, y + s * 0.45);
      ctx.quadraticCurveTo(x + s * 0.5, y + s * 0.3, x + s * 0.3, y + s * 0.45);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + s * 0.55, y + s * 0.38);
      ctx.lineTo(x + s * 0.55, y + s * 0.22);
      ctx.lineTo(x + s * 0.85, y + s * 0.22);
      ctx.stroke();
      if (item === "ironLow") dot(x + s * 0.6, y + s * 0.62);
      else cross();
      break;
    }
    case "noDryClean": {
      ctx.beginPath();
      ctx.arc(x + s * 0.5, y + s * 0.5, s * 0.36, 0, Math.PI * 2);
      ctx.stroke();
      cross();
      break;
    }
  }
  ctx.restore();
}

function drawCare(e: Env, top: number) {
  const { ctx, o, p, W, H } = e;
  const items = o.care.length ? o.care : [...CARE_ITEMS];
  const bottom = H - bottomSpace(o);
  const cols = Math.max(1, Math.min(6, o.columns || (items.length <= 4 ? 2 : items.length <= 6 ? 3 : 4)));
  const rows = Math.ceil(items.length / cols);
  const cellW = (W - 200) / cols;
  const cellH = (bottom - top) / rows;
  const s = Math.min(cellW, cellH) * 0.5;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  items.forEach((it, i) => {
    const cx = 100 + cellW * (i % cols) + cellW / 2;
    const cy = top + cellH * Math.floor(i / cols);
    careIcon(ctx, it, cx - s / 2, cy + 10, s, p.accent);
    ctx.fillStyle = p.text;
    const label = o.careLabels[it] ?? it;
    fit(ctx, label, cellW - 30, Math.min(52, s * 0.2) * e.bs, e.weight, e.bf, 16);
    ctx.fillText(label, cx, cy + s + 80);
  });
}

function drawLines(e: Env, top: number, numbered: boolean) {
  const { ctx, o, p, W, H } = e;
  const lines = o.lines.map((l) => l.trim()).filter(Boolean).slice(0, 10);
  const bottom = H - bottomSpace(o);
  const rowH = Math.min(220, (bottom - top) / Math.max(1, lines.length));
  const start = top + Math.max(0, (bottom - top - rowH * lines.length) / 2);
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => {
    const y = start + rowH * i + rowH / 2;
    const r = Math.min(70, rowH * 0.36);
    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.arc(200, y, numbered ? r : r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    if (numbered) {
      ctx.fillStyle = p.headText;
      ctx.textAlign = "center";
      ctx.font = `800 ${Math.round(r * 1.1)}px ${e.tf}`;
      ctx.fillText(String(i + 1), 200, y + 4);
    }
    ctx.fillStyle = p.text;
    ctx.textAlign = "left";
    fit(ctx, l, W - 420, Math.min(64, rowH * 0.34) * e.bs, e.weight, e.bf, 20);
    ctx.fillText(l, 320, y);
  });
}

/** Chart'i cizer; doner: canvas (genislik 2000, yukseklik orana gore). */
export function renderChart(kind: ChartKind, d: ChartData, o: ChartOptions): HTMLCanvasElement {
  const W = CHART_W;
  const H = ratioHeight(o.ratio);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  const base = PALETTES[o.theme] ?? PALETTES.light;
  const p: ChartPalette = o.palette ?? { ...base, accent: o.accent, headBg: o.accent };
  const e: Env = {
    ctx,
    o,
    p,
    W,
    H,
    tf: fontStack(o.titleFont),
    bf: fontStack(o.bodyFont),
    ts: Math.min(1.5, Math.max(0.6, o.titleScale ?? 1)),
    bs: Math.min(1.5, Math.max(0.6, o.bodyScale ?? 1)),
    weight: o.bold ? 700 : 500,
    boxes: [],
  };
  const top = header(e);
  if (kind === "size") drawSize(e, d, top);
  else if (kind === "color") drawColors(e, d, top);
  else if (kind === "care") drawCare(e, top);
  else drawLines(e, top, kind === "order");
  footer(e);
  lastBoxes = e.boxes;
  return c;
}

let lastBoxes: DesignBox[] = [];
/** Chart'i cizer ve renk tablosunda her rengin tasarim alanini (0..1 goreli) dondurur. */
export function renderChartWithBoxes(kind: ChartKind, d: ChartData, o: ChartOptions): { canvas: HTMLCanvasElement; boxes: DesignBox[] } {
  const canvas = renderChart(kind, d, o);
  const W = canvas.width;
  const H = canvas.height;
  return { canvas, boxes: lastBoxes.map((b) => ({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H, color: b.color })) };
}

export const canvasToPngBlob = (c: HTMLCanvasElement): Promise<Blob> => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
