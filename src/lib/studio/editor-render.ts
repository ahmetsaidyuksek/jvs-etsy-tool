// Sablon cizimi (YALNIZCA tarayici): yazi katmanlari (kavis, kontur, golge), resim hazirligi (zemin kaldirma), son birlestirme (300 ppi PNG).
// Onizleme ve disa aktarim ayni fonksiyonlari kullanir; ekranda gorunen ile baski dosyasi ayni olur.
import { decodeImage } from "@/lib/imgtrim/browser";
import { setPngPhys } from "@/lib/imgtrim/png-phys";
import { cleanupImage, DEFAULT_CLEANUP } from "./cleanup";
import { VARIANT_BG, type Variant } from "./prompt-core";
import { GOOGLE_FONTS, resolveText, type ImageLayer, type TemplateData, type TextLayer } from "./template-core";

// --- Fontlar --------------------------------------------------------------------------------------------------

const linkLoads = new Map<string, Promise<void>>();
const loadedCustom = new Set<string>();

/** Google fontu CSS'ini bir kez ekler ve stil dosyasi yuklenene kadar bekler (yalnizca 400; kalin hali tarayici tarafindan uretilir). */
function ensureGoogleFont(family: string): Promise<void> {
  if (!(GOOGLE_FONTS as readonly string[]).includes(family)) return Promise.resolve();
  const hit = linkLoads.get(family);
  if (hit) return hit;
  const p = new Promise<void>((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}&display=block`;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });
  linkLoads.set(family, p);
  return p;
}

/** Sablonda kullanilan fontlari yukler ve hazir olmasini bekler. `custom`: kullanici fontlari (aile -> kimlik). */
export async function ensureFonts(families: readonly string[], custom: readonly { id: string; family: string }[]): Promise<void> {
  const unique = [...new Set(families)];
  await Promise.all(
    unique.map(async (fam) => {
      const c = custom.find((x) => x.family === fam);
      if (c) {
        if (loadedCustom.has(c.id)) return;
        loadedCustom.add(c.id);
        try {
          const face = new FontFace(fam, `url(/api/studio/font/${c.id})`);
          document.fonts.add(await face.load());
        } catch {
          loadedCustom.delete(c.id);
        }
      } else await ensureGoogleFont(fam);
    }),
  );
  await Promise.all(unique.flatMap((fam) => [document.fonts.load(`400 64px "${fam}"`), document.fonts.load(`700 64px "${fam}"`)]).map((p) => p.catch(() => [])));
}

// --- Yazi katmani ---------------------------------------------------------------------------------------------

export type Raster = { canvas: HTMLCanvasElement; width: number; height: number };

const fontOf = (l: TextLayer) => `${l.italic ? "italic " : ""}${l.fontWeight === "bold" ? 700 : 400} ${l.fontSize}px "${l.fontFamily}"`;

function setupCtx(ctx: CanvasRenderingContext2D, l: TextLayer) {
  ctx.font = fontOf(l);
  ctx.textBaseline = "alphabetic";
  // Harf araligi (destekleyen tarayicilarda)
  (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(l.charSpacing / 1000) * l.fontSize}px`;
}

/**
 * Yazi katmanini kendi tuvaline cizer (tuval pikseli olcegi; `scale` onizleme icin kucultme). Duz ya da kavisli; kontur arkada, golge kontur/dolgu ile.
 * Doner: merkezlenmis raster (katmanin left/top'u raster merkezidir).
 */
export function renderTextLayer(l: TextLayer, variant: Variant, values: Readonly<Record<string, string>>, scale = 1): Raster {
  const text = resolveText(l.text, values, l.uppercase) || " ";
  const s = Math.max(0.05, scale);
  const L: TextLayer = { ...l, fontSize: l.fontSize * s, width: l.width * s, stroke: l.stroke ? { ...l.stroke, width: l.stroke.width * s } : null, shadow: l.shadow ? { ...l.shadow, blur: l.shadow.blur * s, offsetX: l.shadow.offsetX * s, offsetY: l.shadow.offsetY * s } : null };
  const measureCtx = document.createElement("canvas").getContext("2d")!;
  setupCtx(measureCtx, L);
  const sw = L.stroke?.width ?? 0;
  const sh = L.shadow ? L.shadow.blur + Math.max(Math.abs(L.shadow.offsetX), Math.abs(L.shadow.offsetY)) : 0;
  const pad = Math.ceil(sw + sh + L.fontSize * 0.3);
  const fill = l.fill[variant];
  const stroke = l.stroke ? l.stroke.color[variant] : null;
  const shadowColor = l.shadow ? l.shadow.color[variant] : null;

  const paint = (ctx: CanvasRenderingContext2D, draw: (mode: "stroke" | "fill") => void) => {
    setupCtx(ctx, L);
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;
    if (stroke && sw > 0) {
      ctx.save();
      if (shadowColor) Object.assign(ctx, { shadowColor, shadowBlur: L.shadow!.blur, shadowOffsetX: L.shadow!.offsetX, shadowOffsetY: L.shadow!.offsetY });
      ctx.strokeStyle = stroke;
      ctx.lineWidth = sw * 2;
      draw("stroke");
      ctx.restore();
    }
    ctx.save();
    if (shadowColor && !(stroke && sw > 0)) Object.assign(ctx, { shadowColor, shadowBlur: L.shadow!.blur, shadowOffsetX: L.shadow!.offsetX, shadowOffsetY: L.shadow!.offsetY });
    ctx.fillStyle = fill;
    draw("fill");
    ctx.restore();
  };

  if (Math.abs(L.curve) < 1) {
    const lines = text.split("\n");
    const lineH = L.fontSize * L.lineHeight;
    const widths = lines.map((x) => measureCtx.measureText(x).width);
    const W = Math.ceil(Math.max(1, ...widths) + 2 * pad);
    const H = Math.ceil(lines.length * lineH + 2 * pad);
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d")!;
    paint(ctx, (mode) => {
      lines.forEach((line, i) => {
        const x = L.align === "left" ? pad : L.align === "right" ? W - pad - widths[i] : (W - widths[i]) / 2;
        const y = pad + i * lineH + L.fontSize * 0.8 + (lineH - L.fontSize) / 2;
        if (mode === "stroke") ctx.strokeText(line, x, y);
        else ctx.fillText(line, x, y);
      });
    });
    return { canvas: c, width: W, height: H };
  }

  // Kavisli: tek satir, harfler daire yayina dizilir
  const line = text.replace(/\n/g, " ");
  const chars = [...line];
  const widths = chars.map((ch) => measureCtx.measureText(ch).width + (L.charSpacing / 1000) * L.fontSize);
  const total = widths.reduce((a, b) => a + b, 0);
  const chord = Math.max(L.width, L.fontSize);
  const sag = (Math.abs(L.curve) / 100) * (chord / 2);
  const r = Math.max(L.fontSize, (sag * sag + (chord / 2) ** 2) / (2 * sag));
  const span = total / r;
  const up = L.curve > 0;
  const extentX = r * Math.sin(Math.min(span / 2, Math.PI / 2)) * 2 + (span > Math.PI ? 2 * r * (1 - Math.cos(Math.min(span / 2 - Math.PI / 2, Math.PI / 2))) : 0);
  const extentY = r * (1 - Math.cos(Math.min(span / 2, Math.PI)));
  const W = Math.ceil(Math.max(extentX, L.fontSize) + 2 * L.fontSize + 2 * pad);
  const H = Math.ceil(extentY + 2.2 * L.fontSize + 2 * pad);
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  // Dairenin merkezi: yukari kavis -> asagida; asagi kavis -> yukarida
  const cx = W / 2;
  const cy = up ? pad + L.fontSize * 1.1 + r : H - pad - L.fontSize * 1.1 - r;
  paint(ctx, (mode) => {
    let a = up ? -Math.PI / 2 - span / 2 : Math.PI / 2 + span / 2;
    chars.forEach((ch, i) => {
      const half = widths[i] / 2 / r;
      a += up ? half : -half;
      ctx.save();
      ctx.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
      ctx.rotate(up ? a + Math.PI / 2 : a - Math.PI / 2);
      ctx.textAlign = "center";
      const y = up ? 0 : L.fontSize * 0.75;
      if (mode === "stroke") ctx.strokeText(ch, 0, y);
      else ctx.fillText(ch, 0, y);
      ctx.restore();
      a += up ? half : -half;
    });
  });
  return { canvas: c, width: W, height: H };
}

// --- Resim (artwork) --------------------------------------------------------------------------------------------

const artCache = new Map<string, Promise<HTMLCanvasElement>>();

/** Studyo gorselini indirir, duz zemini kaldirir (kirpmadan; yapay zeka yerlesimi resme oransal kalir) ve tuval olarak doner. */
export function loadArtwork(imageId: string, variant: Variant, opts: { tolerance?: number; removeBg?: boolean } = {}): Promise<HTMLCanvasElement> {
  const key = `${imageId}:${opts.tolerance ?? DEFAULT_CLEANUP.tolerance}:${opts.removeBg !== false}`;
  const hit = artCache.get(key);
  if (hit) return hit;
  const p = (async () => {
    const res = await fetch(`/api/studio/image/${imageId}`);
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`);
    const src = await decodeImage(await res.blob());
    const bg = VARIANT_BG[variant];
    const { image } = cleanupImage(src, { ...DEFAULT_CLEANUP, tolerance: opts.tolerance ?? DEFAULT_CLEANUP.tolerance, key: bg.rgb, trim: false, skipKey: opts.removeBg === false });
    const c = document.createElement("canvas");
    c.width = image.width;
    c.height = image.height;
    c.getContext("2d")!.putImageData(new ImageData(image.data as Uint8ClampedArray<ArrayBuffer>, image.width, image.height), 0, 0);
    return c;
  })();
  artCache.set(key, p);
  p.catch(() => artCache.delete(key));
  return p;
}

// --- Son birlestirme --------------------------------------------------------------------------------------------

function drawCentered(ctx: CanvasRenderingContext2D, src: CanvasImageSource, left: number, top: number, w: number, h: number, angle: number, opacity = 1) {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(left, top);
  ctx.rotate((angle * Math.PI) / 180);
  ctx.drawImage(src, -w / 2, -h / 2, w, h);
  ctx.restore();
}

/** Sablonu tam boyutta (ornegin 4500x5400) cizer: seffaf zemin, resim + yazilar. `background` verilirse zemin boyanir (onizleme). */
export async function composeTemplate(
  t: Pick<TemplateData, "width" | "height" | "layers" | "images">,
  variant: Variant,
  values: Readonly<Record<string, string>>,
  opts: { artwork?: HTMLCanvasElement | null; background?: string | null; scale?: number } = {},
): Promise<HTMLCanvasElement> {
  const scale = opts.scale ?? 1;
  const c = document.createElement("canvas");
  c.width = Math.round(t.width * scale);
  c.height = Math.round(t.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  if (opts.background) {
    ctx.fillStyle = opts.background;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  const art = opts.artwork ?? null;
  for (const l of t.layers) {
    if (l.kind === "image") {
      if (!art) continue;
      const w = l.width * scale;
      drawCentered(ctx, art, l.left * scale, l.top * scale, w, w * (art.height / art.width), l.angle, l.opacity);
    } else {
      const r = renderTextLayer(l, variant, values, scale);
      drawCentered(ctx, r.canvas, l.left * scale, l.top * scale, r.width, r.height, l.angle);
    }
  }
  return c;
}

/** Birlestirilmis tuvali 300 ppi PNG'ye cevirir. */
export async function canvasToPng(c: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("PNG oluşturulamadı.");
  return new Blob([setPngPhys(new Uint8Array(await blob.arrayBuffer())) as BlobPart], { type: "image/png" });
}

/** Resim katmaninin yuksekligi (tuvalde), resmin oranina gore. */
export const imageLayerHeight = (l: ImageLayer, art: HTMLCanvasElement | null) => (art ? l.width * (art.height / art.width) : l.width);
