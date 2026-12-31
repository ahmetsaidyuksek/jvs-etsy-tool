import { boxBlur, luminanceFromRgba } from "@/lib/mockups/realism";

export type Finish = { folds: number; light: number; texture: number; perspective: number; color: number; saturation: number };
export const natural: Finish = { folds: 58, light: 70, texture: 52, perspective: 24, color: 85, saturation: 100 };
export const controls = ["folds", "light", "texture", "perspective", "color", "saturation"] as const;
export const presetNames = ["soft", "natural", "vivid"] as const;
export const presets: Record<typeof presetNames[number], Finish> = {
  soft: { folds: 65, light: 80, texture: 78, perspective: 24, color: 38, saturation: 85 },
  natural,
  vivid: { folds: 38, light: 44, texture: 24, perspective: 20, color: 99, saturation: 116 },
};
export function selectedPreset(finish: Finish) {
  return presetNames.find(name => controls.every(key => presets[name][key] === finish[key]));
}

const limit = (n: number, bound: number) => Math.max(-bound, Math.min(bound, n));

/** Separate the shirt's weave from wrinkles and broad illumination. All lengths
 * follow the photo scale so zoom and download use the same fold directions. */
export function fabricMaps(rgba: Uint8ClampedArray, w: number, h: number) {
  const luma = luminanceFromRgba(rgba);
  const side = Math.min(w, h);
  const fine = boxBlur(luma, w, h, Math.max(1, side / 900), 1);
  const fold = boxBlur(luma, w, h, Math.max(1, side / 160), 2);
  const base = boxBlur(luma, w, h, Math.max(2, side / 20), 2);
  const dx = new Float32Array(w * h), dy = new Float32Array(w * h);
  const step = Math.max(1, Math.round(side / 210));
  for (let y = 0; y < h; y++) {
    const up = Math.max(0, y - step) * w, down = Math.min(h - 1, y + step) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const across = fold[y * w + Math.min(w - 1, x + step)] - fold[y * w + Math.max(0, x - step)];
      const along = fold[down + x] - fold[up + x];
      // Compress strong edges and avoid amplifying sensor noise on black shirts.
      const norm = 1 / (0.042 + base[i] * 0.17 + Math.hypot(across, along));
      dx[i] = across * norm;
      dy[i] = along * norm;
      luma[i] = limit((luma[i] - fine[i]) / (0.13 + base[i]), 0.16);
    }
  }
  return { dx, dy, weave: luma, fine, base };
}

type Maps = ReturnType<typeof fabricMaps>;
type Patch = { width: number; height: number; data: Uint8ClampedArray };
type Print = { cx: number; cy: number; width: number; height: number; radians: number };

/** Reverse map each target pixel into the print. Interpolate premultiplied
 * channels so clear PNG edges cannot create black or white fringes. */
export function printInk(target: Patch, maps: Maps, ink: Patch, print: Print, settings: Finish) {
  const { width: w, height: h, data } = target;
  const { dx, dy, weave, fine, base } = maps;
  const { cx, cy, width: pw, height: ph, radians } = print;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const bend = settings.perspective / 100;
  const travel = Math.min(pw, ph) * settings.folds * 0.00038;
  const saturation = settings.saturation / 100;
  const light = settings.light / 100, texture = settings.texture / 100, color = settings.color / 100;
  const rx = (Math.abs(cos * pw) + Math.abs(sin * ph)) * 0.64 + travel + 2;
  const ry = (Math.abs(sin * pw) + Math.abs(cos * ph)) * 0.64 + travel + 2;
  const left = Math.max(0, Math.floor(cx - rx)), top = Math.max(0, Math.floor(cy - ry));
  const right = Math.min(w, Math.ceil(cx + rx)), bottom = Math.min(h, Math.ceil(cy + ry));
  const stride = Math.max(1, Math.floor(Math.min(pw, ph) / 90));
  let sum = 0, samples = 0;
  for (let y = top; y < bottom; y += stride) {
    for (let x = left; x < right; x += stride) {
      const u = (x - cx) * cos + (y - cy) * sin, v = (y - cy) * cos - (x - cx) * sin;
      if (Math.abs(u) < pw * 0.42 && Math.abs(v) < ph * 0.42) {
        sum += base[y * w + x];
        samples++;
      }
    }
  }
  const reference = sum / Math.max(1, samples);
  const source = ink.data, row = ink.width * 4;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const i = y * w + x, j = i * 4;
      const px = x + 0.5 - cx - dx[i] * travel, py = y + 0.5 - cy - dy[i] * travel;
      const u = (px * cos + py * sin) / pw, v = (py * cos - px * sin) / ph;
      // Foreshorten the sides and gently curve horizontal lines around the torso.
      const side = u * u * 4;
      const sx = (0.5 + u * (1 + bend * (0.105 * side + v * 0.19))) * (ink.width - 2) + 0.5;
      const sy = (0.5 + v + bend * (side - 0.33) * 0.06) * (ink.height - 2) + 0.5;
      if (sx < 0 || sy < 0 || sx >= ink.width - 1 || sy >= ink.height - 1) continue;
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      const p = y0 * row + x0 * 4, a = sx - x0, b = sy - y0;
      const q0 = (1 - a) * (1 - b) * source[p + 3], q1 = a * (1 - b) * source[p + 7];
      const q2 = (1 - a) * b * source[p + row + 3], q3 = a * b * source[p + row + 7];
      const alpha = q0 + q1 + q2 + q3;
      if (alpha < 0.5) continue;
      const relative = (fine[i] - base[i]) / (0.11 + base[i]) + 0.62 * (base[i] - reference) / (0.13 + reference);
      const tone = light * limit(relative, 0.72) + texture * weave[i] * 1.65;
      const coverage = (alpha / 255) * (0.79 + 0.21 * color) * (1 - texture * Math.abs(weave[i]));
      const sample = (n: number) => (q0 * source[n] + q1 * source[n + 4] + q2 * source[n + row] + q3 * source[n + row + 4]) / alpha;
      const red = sample(p), green = sample(p + 1), blue = sample(p + 2);
      const gray = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      for (let k = 0; k < 3; k++) {
        const channel = k === 0 ? red : k === 1 ? green : blue;
        const pigment = Math.max(0, Math.min(255, gray + saturation * (channel - gray)));
        // Preserve highlight headroom on white ink and reflected light on black.
        const lit = pigment + tone * (tone < 0 ? pigment : 45 + 0.65 * Math.min(pigment, 255 - pigment));
        data[j + k] += (Math.max(0, Math.min(255, lit)) - data[j + k]) * coverage;
      }
    }
  }
}
