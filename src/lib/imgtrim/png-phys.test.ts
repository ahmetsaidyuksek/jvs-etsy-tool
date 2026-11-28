// Calistirma: npx -y tsx@4.20.6 --tsconfig tsconfig.json --test src/lib/imgtrim/png-phys.test.ts
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { test } from "node:test";
import { PPM_300, crc32, readPngPhys, setPngPhys } from "./png-phys";

const enc = (s: string) => new TextEncoder().encode(s);

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length, false);
  out.set(enc(type), 4);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)), false);
  return out;
}

/** 1x1 seffaf RGBA PNG; istenirse pHYs ile. */
function makePng(withPhys?: number): Uint8Array {
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, 1, false);
  v.setUint32(4, 1, false);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const idat = new Uint8Array(deflateSync(Buffer.from([0, 0, 0, 0, 0])));
  const parts: Uint8Array[] = [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr)];
  if (withPhys) {
    const p = new Uint8Array(9);
    const pv = new DataView(p.buffer);
    pv.setUint32(0, withPhys, false);
    pv.setUint32(4, withPhys, false);
    p[8] = 1;
    parts.push(chunk("pHYs", p));
  }
  parts.push(chunk("IDAT", idat), chunk("IEND", new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const chunkTypes = (png: Uint8Array): string[] => {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const types: string[] = [];
  let pos = 8;
  while (pos + 12 <= png.length) {
    types.push(String.fromCharCode(...png.subarray(pos + 4, pos + 8)));
    pos += 12 + v.getUint32(pos, false);
  }
  return types;
};

test("crc32: bilinen test vektoru", () => {
  assert.equal(crc32(enc("123456789")), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test("pHYs yoksa IHDR'den sonra eklenir; 300 ppi ve CRC dogru", () => {
  const out = setPngPhys(makePng());
  assert.deepEqual(chunkTypes(out), ["IHDR", "pHYs", "IDAT", "IEND"]);
  const phys = readPngPhys(out)!;
  assert.deepEqual({ x: phys.x, y: phys.y, unit: phys.unit, crcOk: phys.crcOk }, { x: PPM_300, y: PPM_300, unit: 1, crcOk: true });
  assert.equal(PPM_300, 11811);
});

test("var olan pHYs degistirilir (cift olmaz)", () => {
  const out = setPngPhys(makePng(2835));
  assert.deepEqual(chunkTypes(out), ["IHDR", "pHYs", "IDAT", "IEND"]);
  assert.equal(readPngPhys(out)!.x, 11811);
});

test("diger parcalar (IDAT) bayt bayt korunur; iki kez uygulamak ayni sonucu verir", () => {
  const src = makePng();
  const once = setPngPhys(src);
  assert.deepEqual(setPngPhys(once), once);
  assert.equal(once.length, src.length + 21);
});

test("gecersiz girdi hata verir", () => {
  assert.throws(() => setPngPhys(new Uint8Array(40)), /PNG/);
  assert.throws(() => setPngPhys(makePng(), 0), /çözünürlük/);
  const cut = makePng().subarray(0, 40);
  assert.throws(() => setPngPhys(cut));
});
