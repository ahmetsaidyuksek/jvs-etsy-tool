// PNG pHYs parcasi yazici (saf fonksiyon): 300 ppi = 11811 piksel/metre.
// Mevcut pHYs varsa degistirilir; yoksa IHDR'den hemen sonra eklenir. Parca CRC'si hesaplanir.

export const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
/** 300 ppi / 0,0254 m = 11811 piksel/metre. */
export const PPM_300 = 11811;

let crcTable: Uint32Array | null = null;

/** CRC-32 (IEEE, PNG'nin kullandigi). `crc32("123456789") === 0xCBF43926`. */
export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u32(view: DataView, offset: number): number {
  return view.getUint32(offset, false);
}

function buildPhysChunk(ppm: number): Uint8Array {
  const chunk = new Uint8Array(4 + 4 + 9 + 4);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9, false);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  view.setUint32(8, ppm, false);
  view.setUint32(12, ppm, false);
  chunk[16] = 1; // birim: metre
  view.setUint32(17, crc32(chunk.subarray(4, 17)), false);
  return chunk;
}

/** PNG baytlarina (veya var olan pHYs'in yerine) `ppm` piksel/metre yazar. Gecersiz PNG icin hata atar. */
export function setPngPhys(png: Uint8Array, ppm: number = PPM_300): Uint8Array {
  if (!Number.isInteger(ppm) || ppm <= 0) throw new Error("Geçersiz çözünürlük.");
  if (png.length < 8 + 12 || PNG_SIGNATURE.some((b, i) => png[i] !== b)) throw new Error("Geçerli bir PNG değil.");
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [png.subarray(0, 8)];
  let pos = 8;
  let inserted = false;
  let first = true;
  let sawEnd = false;
  while (pos + 12 <= png.length) {
    const len = u32(view, pos);
    const end = pos + 12 + len;
    if (end > png.length) throw new Error("PNG bozuk (parça taşıyor).");
    const type = String.fromCharCode(png[pos + 4], png[pos + 5], png[pos + 6], png[pos + 7]);
    if (first && type !== "IHDR") throw new Error("PNG bozuk (IHDR yok).");
    first = false;
    if (type === "pHYs") {
      pos = end; // eskisi atilir
      continue;
    }
    parts.push(png.subarray(pos, end));
    if (type === "IHDR" && !inserted) {
      parts.push(buildPhysChunk(ppm));
      inserted = true;
    }
    pos = end;
    if (type === "IEND") {
      sawEnd = true;
      break;
    }
  }
  if (!inserted || !sawEnd) throw new Error("PNG bozuk (IHDR/IEND eksik).");
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Test/denetim icin: pHYs degerini okur (yoksa null). */
export function readPngPhys(png: Uint8Array): { x: number; y: number; unit: number; crcOk: boolean } | null {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let pos = 8;
  while (pos + 12 <= png.length) {
    const len = u32(view, pos);
    const type = String.fromCharCode(png[pos + 4], png[pos + 5], png[pos + 6], png[pos + 7]);
    if (type === "pHYs" && len === 9) {
      const stored = u32(view, pos + 8 + len);
      return { x: u32(view, pos + 8), y: u32(view, pos + 12), unit: png[pos + 16], crcOk: stored === crc32(png.subarray(pos + 4, pos + 8 + len)) };
    }
    pos += 12 + len;
  }
  return null;
}
