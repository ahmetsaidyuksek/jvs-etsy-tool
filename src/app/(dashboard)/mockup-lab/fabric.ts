import { boxBlur, luminanceFromRgba, sampleBilinear } from "@/lib/mockups/realism";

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

// The bottom of a narrow valley hides a strip of material. A simple dark
// edge or a broad lighting gradient has no second lip and must not cut ink.
function valleyDepth(field: Float32Array, i: number, stride: number, reach: number) {
  const center = field[i];
  const lip = Math.min(field[i - stride * reach], field[i + stride * reach]);
  const inner = Math.ceil(reach / 2) * stride;
  const near = Math.min(field[i - inner], field[i + inner]);
  const contrast = (lip - center) / (0.08 + lip);
  const sharpness = (near - center) / (0.08 + lip);
  return Math.min(1, Math.max(0, Math.min((contrast - 0.105) / 0.32, (sharpness - 0.035) / 0.16)));
}

function hiddenLength(field: Float32Array, i: number, stride: number, normal: number, reach: number) {
  // Step between the two pixels of a tied minimum. This is a single UV jump, not a
  // transparent hole in the shirt or another stretch of the neighboring ink.
  if (field[i] > field[i - stride] || field[i] >= field[i + stride]) return 0;
  const depth = valleyDepth(field, i, stride, reach);
  if (depth === 0) return 0;
  // A crease continues along its tangent. Suppress isolated dark spots
  // where the field rises steeply in every direction.
  const across = valleyDepth(field, i, normal, reach);
  if (across > 0) {
    const r = Math.ceil(reach / 2);
    const pair = (direction: number) => (field[i - direction * r] + field[i + direction * r]) / 2;
    const tangent = Math.min(pair(normal), pair(stride), pair(normal - stride), pair(normal + stride));
    if (tangent - field[i] > (0.08 + tangent) * 0.09) return 0;
  }
  const weight = depth / (depth + across);
  return reach * 0.85 * depth * weight;
}

// Average only the center reference, never the jump itself. Otherwise a curved
// crease crossing the exact center makes the entire print suddenly jump sides.
function anchor(lengths: Float32Array, w: number, h: number, x: number, y: number, stepX: number, stepY: number) {
  let sum = 0;
  for (let d = -8; d <= 8; d++) {
    sum += (9 - Math.abs(d)) * sampleBilinear(lengths, w, h, x + d * stepX, y + d * stepY);
  }
  return sum / 81;
}

/** Separate the shirt's weave from wrinkles and broad illumination. All lengths
 * follow the photo scale so zoom and download use the same fold directions. */
export function fabricMaps(rgba: Uint8ClampedArray, w: number, h: number) {
  const luma = luminanceFromRgba(rgba);
  const side = Math.min(w, h);
  const fine = boxBlur(luma, w, h, Math.max(1, side / 900), 1);
  const fold = boxBlur(luma, w, h, Math.max(1, side / 160), 2);
  const base = boxBlur(luma, w, h, Math.max(2, side / 20), 2);
  // Prefix lengths in photo pixels. The sign of a light gradient must never
  // change compression into expansion on the opposite side of a fold.
  const extraX = new Float32Array(w * h), extraY = new Float32Array(w * h);
  const reach = Math.max(3, Math.round(side * 0.024));
  const step = Math.max(1, Math.round(side / 210));
  for (let y = 0; y < h; y++) {
    const up = Math.max(0, y - step) * w, down = Math.min(h - 1, y + step) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const across = fold[y * w + Math.min(w - 1, x + step)] - fold[y * w + Math.max(0, x - step)];
      const along = fold[down + x] - fold[up + x];
      const magnitude = Math.hypot(across, along);
      const contrast = Math.max(0, magnitude - 0.006) / (0.12 + base[i]);
      const slope = Math.min(1.35, contrast * 3.3);
      // sqrt(1 + slope²) - 1 is the extra fabric length per screen pixel.
      const stretch = (Math.sqrt(1 + slope * slope) - 1) / Math.max(1e-8, magnitude * magnitude);
      const interior = x >= reach && x + reach < w && y >= reach && y + reach < h;
      const skipX = interior ? hiddenLength(fold, i, 1, w, reach) : 0;
      const skipY = interior ? hiddenLength(fold, i, w, 1, reach) : 0;
      extraX[i] = (x ? extraX[i - 1] : 0) + across * across * stretch + skipX;
      extraY[i] = (y ? extraY[i - w] : 0) + along * along * stretch + skipY;
      luma[i] = limit((luma[i] - fine[i]) / (0.13 + base[i]), 0.16);
    }
  }
  return { extraX, extraY, weave: luma, fine, base };
}

type Maps = ReturnType<typeof fabricMaps>;
type Patch = { width: number; height: number; data: Uint8ClampedArray };
type Print = { cx: number; cy: number; width: number; height: number; radians: number };

/** Reverse map each target pixel into the print. Interpolate premultiplied
 * channels so clear PNG edges cannot create black or white fringes. */
export function printInk(target: Patch, maps: Maps, ink: Patch, print: Print, settings: Finish) {
  const { width: w, height: h, data } = target;
  const { extraX, extraY, weave, fine, base } = maps;
  const { cx, cy, width: pw, height: ph, radians } = print;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  const strength = settings.folds / 100;
  const saturation = settings.saturation / 100;
  const light = settings.light / 100, texture = settings.texture / 100, color = settings.color / 100;
  const rx = (Math.abs(cos * pw) + Math.abs(sin * ph)) * 0.64 + 2;
  const ry = (Math.abs(sin * pw) + Math.abs(cos * ph)) * 0.64 + 2;
  const left = Math.max(0, Math.floor(cx - rx)), top = Math.max(0, Math.floor(cy - ry));
  const right = Math.min(w, Math.ceil(cx + rx)), bottom = Math.min(h, Math.ceil(cy + ry));
  const stride = Math.max(1, Math.floor(Math.min(pw, ph) / 90));
  let sum = 0, samples = 0, low = 1, high = 0;
  for (let y = top; y < bottom; y += stride) {
    for (let x = left; x < right; x += stride) {
      const u = (x - cx) * cos + (y - cy) * sin, v = (y - cy) * cos - (x - cx) * sin;
      if (Math.abs(u) < pw * 0.42 && Math.abs(v) < ph * 0.42) {
        const value = base[y * w + x];
        sum += value;
        low = Math.min(low, value);
        high = Math.max(high, value);
        samples++;
      }
    }
  }
  const reference = sum / Math.max(1, samples);
  // Do not invent a torso bulge on a flat, evenly lit shirt.
  const bend = settings.perspective / 100 * Math.min(1, Math.max(0, high - low) / (0.035 + reference * 0.15));
  const source = ink.data, row = ink.width * 4;
  const spread = Math.min(w, h) * 0.005;
  const anchorY = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    anchorY[x] = anchor(extraY, w, h, x, cy - 0.5, 0, spread);
  }
  for (let y = top; y < bottom; y++) {
    const anchorX = anchor(extraX, w, h, cx - 0.5, y, spread, 0);
    for (let x = left; x < right; x++) {
      const i = y * w + x, j = i * 4;
      // Two successive monotone inverse maps. Each advances by at least one
      // source pixel per projected pixel; neither tries to regain lost width.
      const offsetX = strength * (extraX[i] - anchorX);
      const px = x + 0.5 - cx + offsetX;
      const column = x + offsetX;
      const offsetY = sampleBilinear(extraY, w, h, column, y) - sampleBilinear(anchorY, w, 1, column, 0);
      const py = y + 0.5 - cy + strength * offsetY;
      const u = (px * cos + py * sin) / pw, v = (py * cos - px * sin) / ph;
      // Foreshorten the sides and gently curve horizontal lines around the torso.
      const side = u * u * 4;
      const sx = (0.5 + u * (1 + bend * 0.105 * side)) * (ink.width - 2) + 0.5;
      const sy = (0.5 + v + bend * (side - 0.33) * 0.06 * Math.min(1, pw / ph)) * (ink.height - 2) + 0.5;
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
