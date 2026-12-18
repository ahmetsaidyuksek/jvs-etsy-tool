// Kopyalama ozellikleri icin saf mantik (profil/ilan/kutu kopyalama). "server-only" ve I/O yok; node:test ile test edilir.
import { DESIGN_QUESTION_TEXT, designQuestion, type PersonalizationQuestion } from "@/lib/personalization";
import { sanitizePrintAreas, newBoxId, type PrintArea } from "@/lib/mockups/geometry";
import { DEFAULT_T, type TFunction } from "@/lib/i18n/default-t";

export const PROFILE_NAME_MAX = 80;

/** Profil kopyasinin adi: "<ad> (kopya)", doluysa "<ad> (kopya 2)"... En fazla 80 karakter (ad kisaltilir). */
export function copyProfileName(sourceName: string, taken: ReadonlySet<string>, max: number = PROFILE_NAME_MAX): string {
  const lower = new Set([...taken].map((n) => n.toLowerCase()));
  for (let n = 1; n < 1000; n++) {
    const suffix = n === 1 ? " (copy)" : ` (copy ${n})`;
    const name = `${sourceName.trim().slice(0, Math.max(1, max - suffix.length)).trimEnd()}${suffix}`;
    if (!lower.has(name.toLowerCase())) return name;
  }
  throw new Error("Could not generate a name for the copy.");
}

/** Kopyalanabilir medya satirlari: yuklenmis ve Drive dosyasi olan; digerleri atlanir (sayilir). */
export function partitionCopyable<T extends { status: string; driveFileId: string | null }>(rows: readonly T[]): { copy: T[]; skipped: number } {
  const copy = rows.filter((r) => r.status === "uploaded" && Boolean(r.driveFileId));
  return { copy, skipped: rows.length - copy.length };
}

export type ListingCopyTarget = { skuId: string; profileId: string };

/** Hedef (SKU, profil) cifti zaten bir ilana sahipse Turkce hata, degilse null. `existing` = hedef SKU'daki ilanlarin profilId'leri. */
export function targetPairConflict(target: ListingCopyTarget, existing: readonly { skuId: string | null; profileId: string | null }[], t: TFunction = DEFAULT_T): string | null {
  const hit = existing.some((e) => e.skuId === target.skuId && e.profileId === target.profileId);
  return hit ? t("srv.pairConflict") : null;
}

/** Ayni tasarim (SKU) icin kopyada gorseller (mockup/sabit) tasinir; farkli SKU'da hic gorsel kopyalanmaz. */
export function copiesImages(sourceSkuId: string | null, targetSkuId: string): boolean {
  return sourceSkuId != null && sourceSkuId === targetSkuId;
}

/**
 * Kopya baslik: ayni SKU'da aynen. Farkli SKU'da baslik kaynagin SKU koduysa hedef SKU koduna doner;
 * baska (elle yazilmis) bir baslik aynen kalir (kullanici gozden gecirir).
 */
export function copyTitle(sourceTitle: string, sourceSkuCode: string | null, targetSkuCode: string, sameSku: boolean): string {
  if (sameSku) return sourceTitle;
  if (sourceSkuCode && sourceTitle.trim() === sourceSkuCode.trim()) return targetSkuCode;
  return sourceTitle;
}

/**
 * Kisisellestirme sorulari: SKU'ya ozel "Design" acilir listesi hedef SKU'nun tasarim sayisina gore yeniden kurulur
 * (>1 tasarimsa eklenir, degilse kaldirilir); diger sorular aynen kalir.
 */
export function adaptPersonalizationForDesigns(questions: readonly PersonalizationQuestion[], designCount: number): PersonalizationQuestion[] {
  const rest = questions.filter((q) => !(q.type === "dropdown" && q.text === DESIGN_QUESTION_TEXT));
  return designCount > 1 ? [...rest, designQuestion(designCount)] : rest;
}

/** Kutulari hedef mockup'a kopyalar: temizlenir, her kutu yeni kimlik alir (kimlikler mockup icinde benzersiz kalir). */
export function copyBoxesForTarget(areas: readonly PrintArea[]): PrintArea[] {
  return sanitizePrintAreas(areas).map((a) => ({ ...a, id: newBoxId() }));
}

/** Kutu kopyalama icin hedef secimini dogrular: kaynak haric, ayni profilden, tekrarsiz. Gecerli hedef kimlikleri doner. */
export function validBoxCopyTargets(sourceId: string, requested: readonly string[], sameProfileIds: ReadonlySet<string>): string[] {
  return [...new Set(requested)].filter((id) => id !== sourceId && sameProfileIds.has(id));
}
