// Tasarim silme/geri yukleme yan etkilerinin SAF mantigi: ilanin "Design" listesi, mockup dosya adlari, yeniden numaralama.
import { DESIGN_QUESTION_TEXT, designQuestion } from "@/lib/personalization";
import { designFileName, extensionOf, type DesignRole } from "@/lib/uploads/naming";
import type { Row, Snapshot } from "./model";

const DESIGN_OPTION_RE = /^Design \d+$/;

/**
 * Ilanin kisisellestirme JSON'undaki otomatik "Design" listesini tasarim sayisina gore gunceller.
 * Liste yoksa eklenmez (kullanici kaldirmis olabilir). Sayi <= 1 ise liste kaldirilir.
 * @returns degisiklik varsa yeni JSON, yoksa null
 */
export function adjustDesignQuestionJson(json: string, newCount: number, opts: { addIfMissing?: boolean } = {}): string | null {
  let list: unknown;
  try {
    list = JSON.parse(json);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const idx = list.findIndex((q) => {
    const o = q as { type?: unknown; text?: unknown; options?: unknown } | null;
    return (
      !!o &&
      o.type === "dropdown" &&
      o.text === DESIGN_QUESTION_TEXT &&
      Array.isArray(o.options) &&
      o.options.length > 0 &&
      o.options.every((x) => typeof x === "string" && DESIGN_OPTION_RE.test(x))
    );
  });
  if (idx < 0) {
    // Liste yok: geri yuklemede (1 -> 2 tasarim) yeniden eklenir; baska durumda kullanici kaldirmis olabilir.
    if (opts.addIfMissing && newCount > 1) return JSON.stringify([...list, designQuestion(newCount)]);
    return null;
  }
  const next = [...list];
  if (newCount <= 1) next.splice(idx, 1);
  else {
    const current = (list[idx] as { options: string[] }).options.length;
    if (current === newCount) return null;
    next[idx] = { ...(list[idx] as object), options: designQuestion(newCount).options };
  }
  return JSON.stringify(next);
}

/** "CHR-0001 - 2 - Black - Front.jpg" -> tasarim numarasi parcasi degistirilir. Taninmazsa ad aynen doner. */
export function renumberMockupFileName(fileName: string, newNumber: number): string {
  return fileName.replace(/^(.*? - )(\d+)( - .*)$/, (_m, a: string, _n: string, b: string) => `${a}${newNumber}${b}`);
}

/** Kalan tasarimlarin (sirali) yeni numaralari: id -> 1..N */
export function newNumbers(orderedIds: readonly string[]): Map<string, number> {
  return new Map(orderedIds.map((id, i) => [id, i + 1]));
}

/**
 * design geri yuklemesi: tasarim SKU'nun SONUNA (yeni numarayla) eklenir; dosya ve mockup adlari yeni numaraya cekilir.
 * Eski numara baska bir tasarim tarafindan kullaniliyor olabilir, bu yuzden numara degistirilir.
 */
export function remapDesignSnapshot(s: Snapshot, newNumber: number, skuCode: string): Snapshot {
  const out: Snapshot = { ...s, rows: { ...s.rows } };
  out.rows.SkuDesign = (s.rows.SkuDesign ?? []).map((r) => ({ ...r, number: newNumber }));
  out.rows.SkuFile = (s.rows.SkuFile ?? []).map((r) => ({
    ...r,
    fileName: designFileName(skuCode, newNumber, r.role as DesignRole, extensionOf(String(r.fileName))),
  }));
  out.rows.GeneratedMockup = (s.rows.GeneratedMockup ?? []).map((r: Row) => ({
    ...r,
    designNumber: newNumber,
    fileName: renumberMockupFileName(String(r.fileName), newNumber),
  }));
  return out;
}
