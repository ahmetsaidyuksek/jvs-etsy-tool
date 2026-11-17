// Dosya adlarindan rol belirteci ve eslestirme anahtari cikarir. Saf fonksiyonlar; istemci ve sunucuda kullanilabilir.
import type { FileRole } from "@/lib/sections/types";

const SEPARATORS = /[_\-\s.]+/;
const ROLE_TOKENS: Record<string, FileRole> = {
  front: "front",
  on: "front",
  ön: "front",
  f: "front",
  back: "back",
  arka: "back",
  b: "back",
  sleeve: "sleeve",
  kol: "sleeve",
  sleeveleft: "sleeve",
  sleeveright: "sleeve",
  sol: "sleeve",
  sag: "sleeve",
  sağ: "sleeve",
};

export type ParsedFileName = {
  /** Gruplama anahtari: rol belirteci atilmis, kucuk harfli, ayiricilar tek bosluk */
  key: string;
  /** Dosya adinin sonundaki rol belirteci (yoksa null) */
  role: FileRole | null;
};

function lower(s: string): string {
  return s.normalize("NFC").toLocaleLowerCase("tr-TR");
}

function stripExtension(name: string): string {
  return name.replace(/\.[a-z0-9]{2,5}$/i, "");
}

function normalizeKey(s: string): string {
  return lower(s).split(SEPARATORS).filter(Boolean).join(" ");
}

export function parseFileName(fileName: string): ParsedFileName {
  const base = stripExtension(fileName.trim());
  const m = /^(.*[^_\-\s.])[_\-\s.]+([^_\-\s.]+)$/u.exec(base);
  if (m) {
    const role = ROLE_TOKENS[lower(m[2])];
    if (role) return { key: normalizeKey(m[1]), role };
  }
  return { key: normalizeKey(base), role: null };
}
