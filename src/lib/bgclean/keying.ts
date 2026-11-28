// Renk anahtari ile arka plan kaldirma: kenardan tasirma (flood fill) + kenar rengi cozme.
import { rgbToLab, unpremultiply } from "./color";
import type { Rgb, RgbaImage } from "./types";

/** Alfasi bunun ustunde kestirilen kenar pikselleri tam opak sayilir (JPEG gurultusu alfayi oynatmasin). */
const OPAQUE_ABOVE = 0.92;
/** Bu alfanin altindaki piksel zaten "bos" sayilir (tasirma buradan gecer). */
const EMPTY_ALPHA = 8;

export type KeyOptions = {
  key: Rgb;
  tolerance: number;
  removeEnclosed: boolean;
  decontaminate: boolean;
};

/**
 * Anahtar renge `tolerance` icinde olan pikselleri seffaf yapar. Varsayilan: yalnizca goruntu kenarina bagli
 * (4 komsulu, yinelemesiz yigin tabanli tasirma) bolge; `removeEnclosed` ise icerdeki ayni renkli alanlar da silinir.
 * Dondurur: silinen piksel sayisi. `img.data` yerinde degisir.
 */
export function removeColorKey(img: RgbaImage, opts: KeyOptions): number {
  const { width: w, height: h, data } = img;
  const n = w * h;
  const keyLab = [0, 0, 0];
  rgbToLab(opts.key.r, opts.key.g, opts.key.b, keyLab);
  const lab = [0, 0, 0];
  const tol = opts.tolerance;
  const tol2 = tol * tol;

  // Piksel basina anahtar uzakligi (kare); son rengi onbellekler.
  let lr = -1, lg = -1, lb = -1, lastD2 = 0;
  const dist2 = (i: number): number => {
    const o = i * 4;
    if (data[o + 3] < EMPTY_ALPHA) return 0;
    const r = data[o], g = data[o + 1], b = data[o + 2];
    if (r === lr && g === lg && b === lb) return lastD2;
    rgbToLab(r, g, b, lab);
    const dl = lab[0] - keyLab[0], da = lab[1] - keyLab[1], db = lab[2] - keyLab[2];
    lr = r;
    lg = g;
    lb = b;
    lastD2 = dl * dl + da * da + db * db;
    return lastD2;
  };

  const removed = new Uint8Array(n);
  let count = 0;

  if (opts.removeEnclosed) {
    for (let i = 0; i < n; i++) {
      if (dist2(i) <= tol2) {
        removed[i] = 1;
        count++;
      }
    }
  } else {
    let stack = new Int32Array(Math.min(n, 1 << 16));
    let sp = 0;
    const push = (i: number) => {
      if (removed[i]) return;
      if (dist2(i) > tol2) return;
      removed[i] = 1;
      count++;
      if (sp === stack.length) {
        const bigger = new Int32Array(Math.min(n, stack.length * 2));
        bigger.set(stack);
        stack = bigger;
      }
      stack[sp++] = i;
    };
    for (let x = 0; x < w; x++) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y++) {
      push(y * w);
      push(y * w + w - 1);
    }
    while (sp > 0) {
      const i = stack[--sp];
      const x = i % w;
      const y = (i - x) / w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (y > 0) push(i - w);
      if (y < h - 1) push(i + w);
    }
  }

  if (opts.decontaminate && count > 0) decontaminateEdges(img, removed, opts.key, keyLab);

  for (let i = 0; i < n; i++) if (removed[i]) data[i * 4 + 3] = 0;
  return count;
}

/**
 * Silinen bolgeye komsu (8 komsu, 2 halka) piksellerde alfayi anahtara uzakliktan kestirir ve rengi
 * un-premultiply eder: p = a*F + (1-a)*K. F, banda ait olmayan yakin opak piksellerin ortalamasidir.
 */
function decontaminateEdges(img: RgbaImage, removed: Uint8Array, key: Rgb, keyLab: number[]): void {
  const { width: w, height: h, data } = img;
  const n = w * h;
  // halka: 1 = silinene komsu, 2 = bir ic halka
  const ring = new Uint8Array(n);
  const near = (i: number, pred: (j: number) => boolean): boolean => {
    const x = i % w;
    const y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        if (pred(yy * w + xx)) return true;
      }
    }
    return false;
  };
  for (let i = 0; i < n; i++) if (!removed[i] && near(i, (j) => removed[j] === 1)) ring[i] = 1;
  for (let i = 0; i < n; i++) if (!removed[i] && !ring[i] && near(i, (j) => ring[j] === 1)) ring[i] = 2;

  const lab = [0, 0, 0];
  const updates: { i: number; a: number; c: Rgb }[] = [];
  for (let i = 0; i < n; i++) {
    if (!ring[i]) continue;
    const o = i * 4;
    rgbToLab(data[o], data[o + 1], data[o + 2], lab);
    const d = Math.hypot(lab[0] - keyLab[0], lab[1] - keyLab[1], lab[2] - keyLab[2]);
    // on plan rengi: 5x5 pencerede halka disi, silinmemis piksellerin ortalamasi
    const x = i % w;
    const y = (i - x) / w;
    let sr = 0, sg = 0, sb = 0, c = 0;
    for (let dy = -2; dy <= 2; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= w) continue;
        const j = yy * w + xx;
        if (removed[j] || ring[j] || data[j * 4 + 3] < EMPTY_ALPHA) continue;
        sr += data[j * 4];
        sg += data[j * 4 + 1];
        sb += data[j * 4 + 2];
        c++;
      }
    }
    if (c === 0) continue;
    rgbToLab(Math.round(sr / c), Math.round(sg / c), Math.round(sb / c), lab);
    const fd = Math.hypot(lab[0] - keyLab[0], lab[1] - keyLab[1], lab[2] - keyLab[2]);
    if (fd < 1) continue;
    const a = Math.max(0, Math.min(1, d / fd));
    if (a > OPAQUE_ABOVE) continue;
    const p: Rgb = { r: data[o], g: data[o + 1], b: data[o + 2] };
    const F: Rgb = { r: sr / c, g: sg / c, b: sb / c };
    // Renk: on plan tahmini ile un-premultiply sonucu; guvenilmez (a cok kucuk) ise on plan ortalamasi.
    const cc = a > 0.05 ? unpremultiply(p, key, a) : { r: Math.round(F.r), g: Math.round(F.g), b: Math.round(F.b) };
    updates.push({ i, a, c: cc });
  }
  for (const u of updates) {
    const o = u.i * 4;
    data[o] = u.c.r;
    data[o + 1] = u.c.g;
    data[o + 2] = u.c.b;
    data[o + 3] = Math.round(data[o + 3] * u.a);
  }
}
