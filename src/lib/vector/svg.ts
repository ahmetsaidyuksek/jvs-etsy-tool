// SVG yardimcilari (saf): imagetracerjs ciktisini sadelestirme, boyut okuma, istatistik.

/** `<svg ...>` acilis etiketinden boyut: once width/height, yoksa viewBox. */
export function parseSvgSize(svg: string): { width: number; height: number } | null {
  const open = /<svg\b[^>]*>/i.exec(svg)?.[0];
  if (!open) return null;
  const num = (name: string): number | null => {
    const m = new RegExp(`\\s${name}\\s*=\\s*"([0-9.]+)(?:px)?"`, "i").exec(open);
    return m ? Number(m[1]) : null;
  };
  const vb = /\sviewBox\s*=\s*"([^"]+)"/i
    .exec(open)?.[1]
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  const w = num("width") ?? (vb && vb.length === 4 ? vb[2] : null);
  const h = num("height") ?? (vb && vb.length === 4 ? vb[3] : null);
  if (!w || !h || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return { width: w, height: h };
}

/** Acilis etiketine acik width/height ekler (viewBox korunur/eklenir); tarayicilar ve Illustrator boyutu boylece bilir. */
export function ensureSvgSize(svg: string, width: number, height: number): string {
  return svg.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const rest = attrs.replace(/\s(width|height)\s*=\s*"[^"]*"/gi, "");
    const hasViewBox = /\sviewBox\s*=/i.test(rest);
    return `<svg width="${width}" height="${height}"${hasViewBox ? "" : ` viewBox="0 0 ${width} ${height}"`}${rest}>`;
  });
}

/** Gereksiz oznitelikleri atar: opak yollarda opacity="1", 0 kalinlikli kontur. */
export function tidySvg(svg: string): string {
  return svg
    .replace(/ stroke="rgb\(\d+,\d+,\d+\)" stroke-width="0"/g, "")
    .replace(/ opacity="1"/g, "")
    .replace(/\s+>/g, ">");
}

export type SvgStats = { paths: number; colors: number; bytes: number };

export function svgStats(svg: string): SvgStats {
  const fills = new Set<string>();
  let paths = 0;
  for (const m of svg.matchAll(/<path\b[^>]*>/g)) {
    paths++;
    const fill = /\sfill="([^"]+)"/.exec(m[0])?.[1];
    if (fill) fills.add(fill.replace(/\s+/g, "").toLowerCase());
  }
  return { paths, colors: fills.size, bytes: new TextEncoder().encode(svg).length };
}
