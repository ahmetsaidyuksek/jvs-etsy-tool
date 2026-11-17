// Dosya adlarindan SKU gruplari cikarir. Saf fonksiyonlar; istemci ve sunucuda kullanilabilir.
import { cleanDesignName } from "@/lib/profiles/build-listing";
import type { FileRole } from "@/lib/sections/types";

const SEPARATORS = /[_\-\s.]+/;
const ROLE_TOKENS: Record<string, Exclude<FileRole, "other">> = {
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
  role: Exclude<FileRole, "other"> | null;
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

/** Bir grupta mevcut roller verildiginde yeni dosyanin rolunu ve (varsa) uyarisini belirler. */
export function resolveRole(
  tokenRole: ParsedFileName["role"],
  taken: ReadonlySet<FileRole>,
): { role: FileRole; warning?: string } {
  if (tokenRole === null) return { role: taken.has("front") ? "other" : "front" };
  if (taken.has(tokenRole)) return { role: "other", warning: "Aynı rolde birden fazla dosya var; Diğer olarak işaretlendi." };
  return { role: tokenRole };
}

export function displayNameForKey(key: string): string {
  return cleanDesignName(key) || key;
}

export type GroupedFile = { index: number; name: string; role: FileRole; warning?: string };
export type FileGroup = { key: string; displayName: string; files: GroupedFile[]; warnings: string[] };

/** Dosya adlarini gruplar. Gruplar ilk gorunme sirasina, dosyalar giris sirasina gore dizilir. */
export function groupFileNames(names: readonly string[]): FileGroup[] {
  const groups = new Map<string, { parsed: { index: number; name: string; role: ParsedFileName["role"] }[] }>();
  names.forEach((name, index) => {
    const p = parseFileName(name);
    const g = groups.get(p.key) ?? { parsed: [] };
    g.parsed.push({ index, name, role: p.role });
    groups.set(p.key, g);
  });

  const out: FileGroup[] = [];
  for (const [key, g] of groups) {
    const taken = new Set<FileRole>();
    const resolved = new Map<number, { role: FileRole; warning?: string }>();
    // Once rol belirteci olanlar, sonra belirtecsizler (belirtecsiz ancak Ön yoksa Ön olur).
    for (const f of g.parsed.filter((x) => x.role !== null)) {
      const r = resolveRole(f.role, taken);
      if (r.role !== "other") taken.add(r.role);
      resolved.set(f.index, r);
    }
    for (const f of g.parsed.filter((x) => x.role === null)) {
      const r = resolveRole(null, taken);
      if (r.role === "front") taken.add("front");
      resolved.set(f.index, r);
    }
    const files = g.parsed.map((f) => ({ index: f.index, name: f.name, ...resolved.get(f.index)! }));
    out.push({
      key,
      displayName: displayNameForKey(key),
      files,
      warnings: files.flatMap((f) => (f.warning ? [`${f.name}: ${f.warning}`] : [])),
    });
  }
  return out;
}
