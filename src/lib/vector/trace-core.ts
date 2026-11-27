// Izleme cekirdegi (Web Worker'da ve testlerde calisir; DOM'a bagli degildir).
import ImageTracer from "imagetracerjs";
import { prepareImage, type PrepareInfo, type RawImage } from "./prepare";
import { buildTracerOptions, type VectorSettings } from "./options";
import { ensureSvgSize, tidySvg } from "./svg";
import { extractPalette, normalizeTransparent } from "./quantize";

export type TraceResult = { svg: string; info: PrepareInfo };

/** Goruntuyu (yerinde degistirerek) vektore cevirir. Saydam renkli katmanlar SVG'ye yazilmaz. */
export function traceImage(img: RawImage, settings: VectorSettings): TraceResult {
  const info = prepareImage(img, settings);
  normalizeTransparent(img);
  const options = buildTracerOptions(settings, info.transparent);
  if (!settings.singleColor) {
    // Kendi paletimiz: kucuk renk alanlari (ince yazi) kaybolmasin; izleyici paleti yeniden ortalamasin.
    const pal = extractPalette(img, options.numberofcolors - (info.transparent ? 1 : 0));
    if (info.transparent) pal.push({ r: 0, g: 0, b: 0, a: 0 });
    if (pal.length > 0) Object.assign(options, { pal, numberofcolors: pal.length, colorquantcycles: 1 });
  }
  const td = ImageTracer.imagedataToTracedata(img, options);
  td.palette.forEach((c, i) => {
    if (c.a < 128) td.layers[i] = [];
    else c.a = 255; // ikiliye indirilmis alfa: kalan renkler tam opak
  });
  const svg = tidySvg(ensureSvgSize(ImageTracer.getsvgstring(td, options), td.width, td.height));
  return { svg, info };
}
