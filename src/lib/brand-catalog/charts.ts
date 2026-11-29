// Chart gorselleri: tarayicida 2D canvas ile (ucretsiz). Size chart, color chart, bakim, siparis adimlari, urun detaylari.
// YALNIZCA istemci. Cikti 2000x2000 PNG (Etsy onerilen kare boyut).
import type { ChartKind } from "./media-core";

export const CHART_SIZE = 2000;

export type ChartTheme = "light" | "dark" | "warm";
export type ChartUnit = "in" | "cm" | "both";
export const CARE_ITEMS = ["washCold", "insideOut", "noBleach", "tumbleLow", "hangDry", "ironLow", "noIronPrint", "noDryClean"] as const;
export type CareItem = (typeof CARE_ITEMS)[number];

export type ChartData = {
  brand: string;
  code: string;
  name: string;
  sizes: string[];
  sizeChart: Record<string, { width: number; length: number; sleeve: number }>;
  colors: { name: string; hex: string | null }[];
};

export type ChartOptions = {
  title: string;
  subtitle: string;
  footer: string;
  theme: ChartTheme;
  accent: string;
  unit: ChartUnit;
  showSleeve: boolean;
  care: CareItem[];
  careLabels: Record<CareItem, string>;
  /** siparis adimlari / urun detaylari: satir basina bir madde */
  lines: string[];
};

const THEMES: Record<ChartTheme, { bg: string; fg: string; muted: string; row: string; line: string }> = {
  light: { bg: "#FFFFFF", fg: "#1D1D1F", muted: "#6B6B70", row: "#F4F4F6", line: "#E2E2E6" },
  dark: { bg: "#17171A", fg: "#F5F5F7", muted: "#A1A1A8", row: "#232328", line: "#34343A" },
  warm: { bg: "#FBF6EE", fg: "#2B2420", muted: "#7A6E64", row: "#F2E9DC", line: "#E3D6C4" },
};

const FONT = "Inter, 'Helvetica Neue', Arial, sans-serif";
const fmtNum = (v: number) => String(Math.round(v * 100) / 100);
const cm = (v: number) => String(Math.round(v * 2.54 * 10) / 10);

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Metni verilen genislige sigacak kadar kucultur. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, size: number, weight = 600, min = 18): number {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT}`;
  while (s > min && ctx.measureText(text).width > maxW) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${FONT}`;
  }
  return s;
}

function header(ctx: CanvasRenderingContext2D, o: ChartOptions, th: (typeof THEMES)[ChartTheme]): number {
  const W = CHART_SIZE;
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, W, W);
  ctx.fillStyle = o.accent;
  ctx.fillRect(0, 0, W, 18);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = th.fg;
  fitText(ctx, o.title, W - 200, 120, 800);
  ctx.fillText(o.title, W / 2, 230);
  let y = 230;
  if (o.subtitle.trim()) {
    ctx.fillStyle = th.muted;
    fitText(ctx, o.subtitle, W - 240, 54, 500);
    ctx.fillText(o.subtitle, W / 2, 320);
    y = 320;
  }
  return y + 90;
}

function footer(ctx: CanvasRenderingContext2D, o: ChartOptions, th: (typeof THEMES)[ChartTheme]) {
  if (!o.footer.trim()) return;
  ctx.textAlign = "center";
  ctx.fillStyle = th.muted;
  fitText(ctx, o.footer, CHART_SIZE - 200, 40, 500);
  ctx.fillText(o.footer, CHART_SIZE / 2, CHART_SIZE - 80);
}

function drawSize(ctx: CanvasRenderingContext2D, d: ChartData, o: ChartOptions, th: (typeof THEMES)[ChartTheme], top: number) {
  const sizes = d.sizes.filter((s) => d.sizeChart[s]);
  const W = CHART_SIZE;
  const left = 120;
  const width = W - 240;
  const cols = ["Size", "Width", "Length", ...(o.showSleeve ? ["Sleeve"] : [])];
  const colW = width / cols.length;
  const bottom = W - (o.footer.trim() ? 200 : 140);
  const rowH = Math.min(150, (bottom - top - 40) / (sizes.length + 1));
  // baslik satiri
  ctx.fillStyle = o.accent;
  rr(ctx, left, top, width, rowH, 24);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const unitLabel = o.unit === "in" ? "in" : o.unit === "cm" ? "cm" : "in / cm";
  cols.forEach((c, i) => {
    const label = i === 0 ? c : `${c} (${unitLabel})`;
    fitText(ctx, label, colW - 30, Math.min(56, rowH * 0.42), 700);
    ctx.fillText(label, left + colW * i + colW / 2, top + rowH / 2);
  });
  sizes.forEach((s, r) => {
    const y = top + rowH * (r + 1);
    if (r % 2 === 0) {
      ctx.fillStyle = th.row;
      ctx.fillRect(left, y, width, rowH);
    }
    const row = d.sizeChart[s];
    const vals = [row.width, row.length, ...(o.showSleeve ? [row.sleeve] : [])];
    const cells = [s, ...vals.map((v) => (o.unit === "in" ? fmtNum(v) : o.unit === "cm" ? cm(v) : `${fmtNum(v)} / ${cm(v)}`))];
    cells.forEach((txt, i) => {
      ctx.fillStyle = i === 0 ? th.fg : th.fg;
      fitText(ctx, txt, colW - 30, Math.min(58, rowH * 0.45), i === 0 ? 800 : 500);
      ctx.fillText(txt, left + colW * i + colW / 2, y + rowH / 2);
    });
  });
  ctx.strokeStyle = th.line;
  ctx.lineWidth = 3;
  rr(ctx, left, top, width, rowH * (sizes.length + 1), 24);
  ctx.stroke();
  if (sizes.length === 0) {
    ctx.fillStyle = th.muted;
    ctx.font = `500 48px ${FONT}`;
    ctx.fillText("—", W / 2, top + 200);
  }
}

function drawColors(ctx: CanvasRenderingContext2D, d: ChartData, o: ChartOptions, th: (typeof THEMES)[ChartTheme], top: number) {
  const n = d.colors.length;
  const W = CHART_SIZE;
  const bottom = W - (o.footer.trim() ? 200 : 120);
  const cols = n <= 4 ? 2 : n <= 9 ? 3 : n <= 16 ? 4 : n <= 30 ? 5 : n <= 42 ? 6 : 7;
  const rows = Math.max(1, Math.ceil(n / cols));
  const cellW = (W - 200) / cols;
  const cellH = (bottom - top) / rows;
  const sw = Math.min(cellW * 0.62, cellH * 0.62);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  d.colors.forEach((c, i) => {
    const cx = 100 + cellW * (i % cols) + cellW / 2;
    const cy = top + cellH * Math.floor(i / cols);
    ctx.fillStyle = c.hex ?? "#CCCCCC";
    rr(ctx, cx - sw / 2, cy + 10, sw, sw, sw * 0.18);
    ctx.fill();
    ctx.strokeStyle = th.line;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = th.fg;
    fitText(ctx, c.name, cellW - 20, Math.max(22, Math.min(46, cellH * 0.13)), 600, 16);
    ctx.fillText(c.name, cx, cy + 10 + sw + Math.max(30, Math.min(56, cellH * 0.16)));
  });
}

/** Basit cizgi ikonlari (bakim talimati). */
function careIcon(ctx: CanvasRenderingContext2D, item: CareItem, x: number, y: number, s: number, color: string) {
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

function drawCare(ctx: CanvasRenderingContext2D, o: ChartOptions, th: (typeof THEMES)[ChartTheme], top: number) {
  const items = o.care.length ? o.care : [...CARE_ITEMS];
  const W = CHART_SIZE;
  const bottom = W - (o.footer.trim() ? 200 : 120);
  const cols = items.length <= 4 ? 2 : items.length <= 6 ? 3 : 4;
  const rows = Math.ceil(items.length / cols);
  const cellW = (W - 200) / cols;
  const cellH = (bottom - top) / rows;
  const s = Math.min(cellW, cellH) * 0.5;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  items.forEach((it, i) => {
    const cx = 100 + cellW * (i % cols) + cellW / 2;
    const cy = top + cellH * Math.floor(i / cols);
    careIcon(ctx, it, cx - s / 2, cy + 10, s, o.accent);
    ctx.fillStyle = th.fg;
    const label = o.careLabels[it] ?? it;
    fitText(ctx, label, cellW - 30, Math.min(52, s * 0.2), 600, 18);
    ctx.fillText(label, cx, cy + s + 80);
  });
}

function drawLines(ctx: CanvasRenderingContext2D, o: ChartOptions, th: (typeof THEMES)[ChartTheme], top: number, numbered: boolean) {
  const lines = o.lines.map((l) => l.trim()).filter(Boolean).slice(0, 10);
  const W = CHART_SIZE;
  const bottom = W - (o.footer.trim() ? 200 : 120);
  const rowH = Math.min(220, (bottom - top) / Math.max(1, lines.length));
  // Maddeler dikeyde ortalanir (az maddede altta bosluk kalmasin)
  const start = top + Math.max(0, (bottom - top - rowH * lines.length) / 2);
  ctx.textBaseline = "middle";
  lines.forEach((l, i) => {
    const y = start + rowH * i + rowH / 2;
    const r = Math.min(70, rowH * 0.36);
    ctx.fillStyle = o.accent;
    ctx.beginPath();
    ctx.arc(200, y, numbered ? r : r * 0.35, 0, Math.PI * 2);
    ctx.fill();
    if (numbered) {
      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.font = `800 ${Math.round(r * 1.1)}px ${FONT}`;
      ctx.fillText(String(i + 1), 200, y + 4);
    }
    ctx.fillStyle = th.fg;
    ctx.textAlign = "left";
    fitText(ctx, l, W - 420, Math.min(64, rowH * 0.34), 600, 20);
    ctx.fillText(l, 320, y);
  });
}

/** Chart'i cizer; doner: 2000x2000 canvas. */
export function renderChart(kind: ChartKind, d: ChartData, o: ChartOptions): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = CHART_SIZE;
  c.height = CHART_SIZE;
  const ctx = c.getContext("2d")!;
  const th = THEMES[o.theme];
  const top = header(ctx, o, th);
  if (kind === "size") drawSize(ctx, d, o, th, top);
  else if (kind === "color") drawColors(ctx, d, o, th, top);
  else if (kind === "care") drawCare(ctx, o, th, top);
  else drawLines(ctx, o, th, top, kind === "order");
  footer(ctx, o, th);
  return c;
}

export const canvasToPngBlob = (c: HTMLCanvasElement): Promise<Blob> => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
