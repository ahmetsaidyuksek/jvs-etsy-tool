// Kisisellestirme sablonu: katman modeli ve saf yardimcilar (istemci ve sunucu ortak; I/O yok).
// Tuval: baski boyutu (varsayilan 4500x5400 px, 300 ppi). Koordinatlar tuval pikseli; nesne merkezine gore (originX/Y = center).

import { VARIANTS, type SpecField, type SpecSample, type Variant } from "./prompt-core";

export const DEFAULT_CANVAS = { width: 4500, height: 5400 } as const;
export const MAX_LAYERS = 30;

export type VariantColors = Record<Variant, string>;

export type ImageLayer = {
  id: string;
  kind: "image";
  left: number;
  top: number;
  /** Gorselin tuvaldeki genisligi (px); yukseklik oranla */
  width: number;
  angle: number;
  opacity: number;
};

export type TextLayer = {
  id: string;
  kind: "text";
  /** Metin; {NAME} gibi alan kodlari icerebilir (sabit yazi + alan karisik olabilir) */
  text: string;
  fontFamily: string;
  fontWeight: "normal" | "bold";
  italic: boolean;
  /** Tuval pikseli */
  fontSize: number;
  uppercase: boolean;
  align: "left" | "center" | "right";
  /** Harf araligi (Fabric charSpacing: em'in 1/1000'i) */
  charSpacing: number;
  lineHeight: number;
  /** -100..100: 0 duz, pozitif yukari kavis (gulumseme tersi), negatif asagi */
  curve: number;
  fill: VariantColors;
  stroke: { color: VariantColors; width: number } | null;
  shadow: { color: VariantColors; blur: number; offsetX: number; offsetY: number } | null;
  left: number;
  top: number;
  angle: number;
  /** Kavis yolunun genisligi (px) */
  width: number;
};

export type Layer = ImageLayer | TextLayer;

export type TemplateField = { placeholder: string; label: string; example: string; maxChars: number; required: boolean };

export type TemplateData = {
  name: string;
  width: number;
  height: number;
  /** Varyant -> StudioImage kimligi */
  images: Partial<Record<Variant, string>>;
  layers: Layer[];
  fields: TemplateField[];
  samples: SpecSample[];
};

/** Secilmis Google fontlari (OFL; ticari baskiya uygun). */
export const GOOGLE_FONTS = [
  "Bebas Neue",
  "Anton",
  "Oswald",
  "Montserrat",
  "Poppins",
  "Archivo Black",
  "Alfa Slab One",
  "Abril Fatface",
  "Playfair Display",
  "Cinzel",
  "Pacifico",
  "Lobster",
  "Dancing Script",
  "Great Vibes",
  "Sacramento",
  "Satisfy",
  "Kaushan Script",
  "Permanent Marker",
  "Caveat",
  "Amatic SC",
  "Bangers",
  "Luckiest Guy",
  "Fredoka",
  "Righteous",
  "Shrikhand",
] as const;

/** Varyanta gore varsayilan yazi renkleri: koyu murekkep (acik tisort), acik murekkep (koyu tisort), notr. */
export const DEFAULT_FILL: VariantColors = { dark: "#1D1D1F", light: "#FFFFFF", neutral: "#5B5B5B" };
export const DEFAULT_STROKE: VariantColors = { dark: "#FFFFFF", light: "#1D1D1F", neutral: "#FFFFFF" };
export const DEFAULT_SHADOW: VariantColors = { dark: "#00000055", light: "#00000099", neutral: "#00000066" };

/** Tasarim onizleme zemini (varyantin tisort rengi) */
export const PREVIEW_BG: VariantColors = { dark: "#F2EFE9", light: "#2B2B2E", neutral: "#9AA3A8" };

let counter = 0;
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}`;

const clampNum = (v: unknown, min: number, max: number, def: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def);
const HEX = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;
const color = (v: unknown, def: string) => (typeof v === "string" && HEX.test(v) ? v.toUpperCase() : def);
const colors = (v: unknown, def: VariantColors): VariantColors => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { dark: color(o.dark, def.dark), light: color(o.light, def.light), neutral: color(o.neutral, def.neutral) };
};

/** Bir alan kodu: {NAME} */
export const token = (placeholder: string) => `{${placeholder}}`;

/** Yeni yazi katmani (varsayilanlar). */
export function newTextLayer(p: Partial<TextLayer> & { text: string }, canvas: { width: number; height: number } = DEFAULT_CANVAS): TextLayer {
  return {
    id: newId("t"),
    kind: "text",
    fontFamily: "Bebas Neue",
    fontWeight: "normal",
    italic: false,
    fontSize: Math.round(canvas.width * 0.09),
    uppercase: false,
    align: "center",
    charSpacing: 0,
    lineHeight: 1,
    curve: 0,
    fill: { ...DEFAULT_FILL },
    stroke: null,
    shadow: null,
    left: canvas.width / 2,
    top: canvas.height * 0.75,
    angle: 0,
    width: Math.round(canvas.width * 0.8),
    ...p,
  };
}

/** Katmanlari dogrular ve temizler (bozuk/fazla alanlar atilir). */
export function sanitizeLayers(raw: unknown, canvas: { width: number; height: number } = DEFAULT_CANVAS): Layer[] {
  if (!Array.isArray(raw)) return [];
  const out: Layer[] = [];
  const W = canvas.width;
  const H = canvas.height;
  for (const it of raw.slice(0, MAX_LAYERS)) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    const id = typeof o.id === "string" && /^[a-z0-9]{1,40}$/i.test(o.id) ? o.id : newId(o.kind === "image" ? "i" : "t");
    if (o.kind === "image") {
      out.push({ id, kind: "image", left: clampNum(o.left, -W, 2 * W, W / 2), top: clampNum(o.top, -H, 2 * H, H * 0.4), width: clampNum(o.width, 10, 3 * W, W * 0.9), angle: clampNum(o.angle, -360, 360, 0), opacity: clampNum(o.opacity, 0, 1, 1) });
    } else if (o.kind === "text") {
      const stroke = o.stroke && typeof o.stroke === "object" ? (o.stroke as Record<string, unknown>) : null;
      const shadow = o.shadow && typeof o.shadow === "object" ? (o.shadow as Record<string, unknown>) : null;
      out.push({
        id,
        kind: "text",
        text: typeof o.text === "string" ? o.text.slice(0, 300) : "",
        fontFamily: typeof o.fontFamily === "string" && o.fontFamily.trim() ? o.fontFamily.trim().slice(0, 60) : "Bebas Neue",
        fontWeight: o.fontWeight === "bold" ? "bold" : "normal",
        italic: o.italic === true,
        fontSize: clampNum(o.fontSize, 8, W, W * 0.09),
        uppercase: o.uppercase === true,
        align: o.align === "left" || o.align === "right" ? o.align : "center",
        charSpacing: clampNum(o.charSpacing, -300, 2000, 0),
        lineHeight: clampNum(o.lineHeight, 0.5, 3, 1),
        curve: clampNum(o.curve, -100, 100, 0),
        fill: colors(o.fill, DEFAULT_FILL),
        stroke: stroke ? { color: colors(stroke.color, DEFAULT_STROKE), width: clampNum(stroke.width, 0, W * 0.05, W * 0.004) } : null,
        shadow: shadow ? { color: colors(shadow.color, DEFAULT_SHADOW), blur: clampNum(shadow.blur, 0, 400, 20), offsetX: clampNum(shadow.offsetX, -400, 400, 10), offsetY: clampNum(shadow.offsetY, -400, 400, 10) } : null,
        left: clampNum(o.left, -W, 2 * W, W / 2),
        top: clampNum(o.top, -H, 2 * H, H * 0.75),
        angle: clampNum(o.angle, -360, 360, 0),
        width: clampNum(o.width, 50, 3 * W, W * 0.8),
      });
    }
  }
  return out;
}

/** Alanlari sablon alanlarina cevirir (yer tutucu, etiket, ornek, sinir). */
export function toTemplateFields(fields: readonly SpecField[], placeholders: readonly string[]): TemplateField[] {
  return fields.map((f, i) => ({ placeholder: placeholders[i], label: f.label, example: f.example, maxChars: f.maxChars, required: f.required }));
}

/** {NAME} kodlarini degerlerle doldurur; deger yoksa yer tutucunun kendisi (NAME) yazilir. Buyuk harf secenegi uygulanir. */
export function resolveText(text: string, values: Readonly<Record<string, string>>, uppercase = false): string {
  const out = text.replace(/\{([A-Z0-9 ]{1,24})\}/g, (_, ph: string) => {
    const v = values[ph];
    return v && v.trim() ? v : ph;
  });
  return uppercase ? out.toLocaleUpperCase("en-US") : out;
}

/** Metindeki alan kodlari. */
export const tokensIn = (text: string): string[] => [...new Set([...text.matchAll(/\{([A-Z0-9 ]{1,24})\}/g)].map((m) => m[1]))];

/** Varsayilan yerlesim: resim ustte, her alan icin alt alta bir yazi katmani. */
export function defaultLayout(fields: readonly TemplateField[], canvas: { width: number; height: number } = DEFAULT_CANVAS): Layer[] {
  const W = canvas.width;
  const H = canvas.height;
  const image: ImageLayer = { id: newId("i"), kind: "image", left: W / 2, top: H * 0.38, width: W * 0.9, angle: 0, opacity: 1 };
  const n = Math.max(1, fields.length);
  const texts = fields.map((f, i) =>
    newTextLayer({ text: token(f.placeholder), fontSize: Math.round(W * (i === 0 ? 0.11 : 0.07)), top: H * (0.74 + (i * 0.16) / n), fontFamily: i === 0 ? "Bebas Neue" : "Montserrat", fontWeight: i === 0 ? "normal" : "bold" }, canvas),
  );
  return [image, ...texts];
}

/** Siparis listesi: her satir bir siparis; degerler virgul / sekme / noktali virgul / | ile alan sirasinda. Bos satirlar atlanir. */
export function parseOrderLines(text: string, fields: readonly TemplateField[]): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split(/\t|;|\||,/).map((x) => x.trim());
    const row: Record<string, string> = {};
    fields.forEach((f, i) => {
      if (parts[i]) row[f.placeholder] = parts[i].slice(0, Math.max(1, f.maxChars));
    });
    if (Object.keys(row).length > 0) out.push(row);
    if (out.length >= 500) break;
  }
  return out;
}

/** Degerlerden guvenli dosya adi parcasi. */
export function fileNameFor(values: Readonly<Record<string, string>>, fallback = "tasarim"): string {
  const base = Object.values(values)
    .filter((v) => v && v.trim())
    .join("-")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return base || fallback;
}

/** Bir degerin alan sinirini asip asmadigi (uyari icin). */
export function tooLong(values: Readonly<Record<string, string>>, fields: readonly TemplateField[]): string[] {
  return fields.filter((f) => (values[f.placeholder] ?? "").length > f.maxChars).map((f) => f.placeholder);
}

/** Yapay zeka yerlesim onerisi (JSON) -> yazi katmanlari. Verilen kutuya (resim) oransal koordinatlar beklenir (x -0.2..1.2, y -0.2..1.6; resmin altina tasabilir); bilinmeyen font -> Bebas Neue. */
export function layersFromSuggestion(raw: string, fields: readonly TemplateField[], canvas: { width: number; height: number } = DEFAULT_CANVAS, extraFonts: readonly string[] = []): TextLayer[] {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const s = text.indexOf("[");
  const e = text.lastIndexOf("]");
  if (s < 0 || e <= s) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(text.slice(s, e + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const fonts = new Set<string>([...GOOGLE_FONTS, ...extraFonts]);
  const known = new Set(fields.map((f) => f.placeholder));
  const W = canvas.width;
  const H = canvas.height;
  const out: TextLayer[] = [];
  for (const it of arr.slice(0, 10)) {
    if (!it || typeof it !== "object") continue;
    const o = it as Record<string, unknown>;
    let t = typeof o.text === "string" ? o.text.slice(0, 120) : "";
    // Yalnizca bilinen alan kodlari kalsin; bilinmeyen {X} duz metne doner
    t = t.replace(/\{([A-Z0-9 ]{1,24})\}/g, (m, ph: string) => (known.has(ph) ? m : ph));
    if (!t.trim()) continue;
    const font = typeof o.fontFamily === "string" && fonts.has(o.fontFamily) ? o.fontFamily : "Bebas Neue";
    const c = colors(o.colors ?? o.fill, DEFAULT_FILL);
    out.push(
      newTextLayer(
        {
          text: t,
          fontFamily: font,
          fontWeight: o.fontWeight === "bold" ? "bold" : "normal",
          uppercase: o.uppercase === true,
          fontSize: Math.round(clampNum(o.size, 0.02, 0.3, 0.08) * W),
          left: clampNum(o.x, -0.2, 1.2, 0.5) * W,
          top: clampNum(o.y, -0.2, 1.6, 0.78) * H,
          curve: clampNum(o.curve, -100, 100, 0),
          charSpacing: clampNum(o.letterSpacing, -100, 800, 0),
          fill: c,
          stroke: o.outline === true ? { color: { ...DEFAULT_STROKE }, width: Math.round(W * 0.004) } : null,
        },
        canvas,
      ),
    );
  }
  return out;
}

/** Varyant listesi (sirali) */
export const TEMPLATE_VARIANTS: readonly Variant[] = VARIANTS;
