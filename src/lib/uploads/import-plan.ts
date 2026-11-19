// Drive Picker ile eklenen tasarim dosyalari: ad cozumleme ve numara/rol esleme. Saf fonksiyonlar (istemci + sunucu).
import { MAX_DESIGNS_PER_SKU } from "@/lib/etsy/limits";
import { parseFileName } from "./grouping";
import { DESIGN_ROLES, DESIGN_ROLE_SUFFIX } from "@/lib/design-roles";
import type { DesignRole } from "./naming";

export const IMPORT_IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export type ImportRow = {
  /** Drive dosya kimligi */
  driveFileId: string;
  name: string;
  mimeType: string;
  /** null: ad taninmadi, kullanici atamali */
  designNumber: number | null;
  role: DesignRole;
  /** true: ad "KOD - N[ - arka|kol|sag kol ic|...].uzanti" kuralina uyuyor */
  recognized: boolean;
};

const ROLE_BY_SUFFIX = new Map<string, DesignRole>(
  DESIGN_ROLES.filter((r) => r !== "front").map((r) => [DESIGN_ROLE_SUFFIX[r], r] as const),
);
const SUFFIX_PATTERN = [...ROLE_BY_SUFFIX.keys()]
  .sort((a, b) => b.length - a.length)
  .map((x) => x.split(" ").join("\\s+"))
  .join("|");

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "CHR-0001 - 3.png" / "CHR-0001 - 3 - arka.png" / "... - kol.png"; baska ad -> tanimsiz (rol belirteci yine denenir). */
export function parseDesignFileName(name: string, skuCode: string): { designNumber: number | null; role: DesignRole; recognized: boolean } {
  const m = new RegExp(`^${escapeRe(skuCode)}\\s+-\\s+(\\d{1,3})(?:\\s+-\\s+(${SUFFIX_PATTERN}))?\\.[a-z0-9]{2,5}$`, "i").exec(name.trim());
  if (m) {
    const n = Number(m[1]);
    if (n >= 1) return { designNumber: n, role: m[2] ? ROLE_BY_SUFFIX.get(m[2].toLowerCase().replace(/\s+/g, " ")) ?? "front" : "front", recognized: true };
  }
  const p = parseFileName(name);
  return { designNumber: null, role: p.role ?? "front", recognized: false };
}

export function defaultImportRows(items: readonly { id: string; name: string; mimeType: string }[], skuCode: string): ImportRow[] {
  return items.map((it) => ({ driveFileId: it.id, name: it.name, mimeType: it.mimeType, ...parseDesignFileName(it.name, skuCode) }));
}

export type NumberingResult = { ok: true; finalNumbers: number[]; newNumbers: number[] } | { ok: false; error: string };

/**
 * Satirlarin tasarim numaralarini kesinlestirir. Var olan numaralar korunur; yeni numaralar (kullanicinin yazdigi,
 * artan sirayla) mevcut en buyuk numaradan sonra bitisik olarak yeniden atanir. Her yeni tasarimda On dosya sart;
 * var olan tasarimda yuklenmis ayni rol varsa reddedilir.
 */
export function resolveNumbering(
  rows: readonly Pick<ImportRow, "designNumber" | "role">[],
  existing: ReadonlyMap<number, ReadonlySet<DesignRole>>,
): NumberingResult {
  if (rows.length === 0) return { ok: false, error: "Dosya seçilmedi." };
  const seen = new Set<string>();
  for (const r of rows) {
    if (r.designNumber === null || !Number.isInteger(r.designNumber) || r.designNumber < 1) {
      return { ok: false, error: "Her dosya için tasarım numarası atanmalı." };
    }
    const k = `${r.designNumber}:${r.role}`;
    if (seen.has(k)) return { ok: false, error: `Tasarım ${r.designNumber} için aynı rolde birden fazla dosya seçildi.` };
    seen.add(k);
    if (existing.get(r.designNumber)?.has(r.role)) {
      return { ok: false, error: `Tasarım ${r.designNumber} için bu rolde zaten yüklenmiş bir dosya var.` };
    }
  }
  const requestedNew = [...new Set(rows.map((r) => r.designNumber!).filter((n) => !existing.has(n)))].sort((a, b) => a - b);
  const max = Math.max(0, ...existing.keys());
  if (max + requestedNew.length > MAX_DESIGNS_PER_SKU) return { ok: false, error: `Bir SKU'da en fazla ${MAX_DESIGNS_PER_SKU} tasarım olabilir.` };
  const remap = new Map(requestedNew.map((n, i) => [n, max + 1 + i]));
  for (const n of requestedNew) {
    if (!rows.some((r) => r.designNumber === n && r.role === "front")) {
      return { ok: false, error: `Yeni tasarım (${n}) için Ön dosya seçilmeli.` };
    }
  }
  return { ok: true, finalNumbers: rows.map((r) => remap.get(r.designNumber!) ?? r.designNumber!), newNumbers: [...remap.values()] };
}
