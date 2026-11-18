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
  s: "sleeve",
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

/** Yalnizca son belirtec rol sayilir: "summer_vibes_back.png" -> taban "summer_vibes", rol back; belirtecsiz ad -> front. */
export function parseDesignFile(fileName: string): { key: string; role: FileRole } {
  const p = parseFileName(fileName);
  return { key: p.key, role: p.role ?? "front" };
}

// --- Klasor gruplama -------------------------------------------------------------------

/** Dogal siralama (sayilar sayi gibi): "tasarim2" < "tasarim10". */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, "tr-TR", { numeric: true, sensitivity: "base" });
}

/** Goreli yoldan ust klasoru verir: "Kok/Alt/x.png" -> "Kok/Alt"; klasorsuz -> "". */
export function folderOfPath(relPath: string): string {
  const parts = relPath.split("/").filter(Boolean);
  parts.pop();
  return parts.join("/");
}

export type FolderGroup<T> = { folder: string; items: T[] };

/**
 * Ogeleri klasore gore gruplar. perFolder=false: tek grup (folder ""). perFolder=true: her klasor ayri grup
 * (klasor adina gore dogal sirayla). Grup ici sira korunur.
 */
export function groupByFolder<T>(items: readonly T[], folderOf: (item: T) => string, perFolder: boolean): FolderGroup<T>[] {
  if (!perFolder) return items.length > 0 ? [{ folder: "", items: [...items] }] : [];
  const map = new Map<string, T[]>();
  for (const it of items) {
    const f = folderOf(it);
    const list = map.get(f);
    if (list) list.push(it);
    else map.set(f, [it]);
  }
  return [...map.entries()].sort((a, b) => naturalCompare(a[0], b[0])).map(([folder, list]) => ({ folder, items: list }));
}

/** Diziyi en fazla `size` ogelik parcalara boler (tasarimlar icin SKU basina 30 sinirinda tasma). */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
