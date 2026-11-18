// Drive'da eksik tasarim dosyalarinin DB'de nasil silinecegi: SAF karar mantigi.
export type DesignDeleteInput = {
  designs: { id: string; number: number; files: { id: string; role: string }[] }[];
  /** Drive'da hala yok olan ve silinmesi onaylanan SkuFile kimlikleri */
  missingFileIds: ReadonlySet<string>;
  /** SKU'ya bagli ilan sayisi */
  listingCount: number;
};

export type DesignDeleteOutcome = {
  /** Yalnizca arka/kol dosyasi eksik olan tasarimlardan silinecek SkuFile satirlari */
  fileIds: string[];
  /** On dosyasi eksik tasarimlar (dosyalariyla birlikte silinir) */
  designIds: string[];
  /** Son tasarim da silindi ve SKU'nun ilani yok: SKU silinir */
  deleteSku: boolean;
  /** Son tasarim silindi ama SKU'nun ilani var: SKU taslak kalir */
  keepSkuDraft: boolean;
};

export function planDesignDeletion(input: DesignDeleteInput): DesignDeleteOutcome {
  const fileIds: string[] = [];
  const designIds: string[] = [];
  for (const d of input.designs) {
    const frontMissing = d.files.some((f) => f.role === "front" && input.missingFileIds.has(f.id));
    if (frontMissing) {
      designIds.push(d.id);
      continue;
    }
    for (const f of d.files) if (input.missingFileIds.has(f.id)) fileIds.push(f.id);
  }
  const lastGone = input.designs.length > 0 && designIds.length === input.designs.length;
  return { fileIds, designIds, deleteSku: lastGone && input.listingCount === 0, keepSkuDraft: lastGone && input.listingCount > 0 };
}

/** Plan onizlemesi icin tek dosyaya ait aciklama. */
export function designDeleteNote(role: string, outcome: DesignDeleteOutcome, designNumber: number): string {
  if (role !== "front") return "bu dosya kaydı veritabanından silinir (tasarımın kalanı korunur).";
  const base = `ön dosya eksik: tasarım ${designNumber} ve dosyaları veritabanından silinir, kalan tasarımlar yeniden numaralanır.`;
  if (outcome.deleteSku) return `${base} Bu SKU'nun son tasarımı; SKU da silinir.`;
  if (outcome.keepSkuDraft) return `${base} SKU'nun son tasarımı ama ilanı var; SKU taslak olarak kalır.`;
  return base;
}
