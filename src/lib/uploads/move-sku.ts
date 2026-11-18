// SKU'yu baska bolume tasima: saf plan olusturucu (DB/Drive yok). Sunucu servisi ve onizleme ayni plani kullanir.
import { formatSkuCode } from "@/lib/sections/code";
import { designFileName, extensionOf, type DesignRole } from "./naming";

export type MoveSkuFile = { id: string; role: string; fileName: string; designNumber: number; driveFileId: string | null };
export type MoveSkuListing = { id: string; origin: string; title: string; syncStatus: string; etsyListingId: string | null };

export type MoveSkuPlan = {
  oldCode: string;
  newCode: string;
  /** Drive SKU klasorunun yeni adi (= yeni kod) */
  folderName: string;
  /** Adi degisecek dosyalar (zaten dogru adda olanlar yok) */
  renames: { skuFileId: string; driveFileId: string | null; from: string; to: string }[];
  listings: {
    /** Bolumu guncellenecek uygulama ilanlari */
    updates: { id: string; newTitle: string | null; markDirty: boolean }[];
    /** Dokunulmayan, magazadan iceri aktarilmis ilan sayisi */
    skippedImported: number;
  };
};

export function planMoveSku(input: {
  oldCode: string;
  targetSectionCode: string;
  newNumber: number;
  files: readonly MoveSkuFile[];
  listings: readonly MoveSkuListing[];
}): MoveSkuPlan {
  const newCode = formatSkuCode(input.targetSectionCode, input.newNumber);
  const renames: MoveSkuPlan["renames"] = [];
  for (const f of input.files) {
    const to = designFileName(newCode, f.designNumber, f.role as DesignRole, extensionOf(f.fileName));
    if (to !== f.fileName) renames.push({ skuFileId: f.id, driveFileId: f.driveFileId, from: f.fileName, to });
  }
  const updates: MoveSkuPlan["listings"]["updates"] = [];
  let skippedImported = 0;
  for (const l of input.listings) {
    if (l.origin === "imported") {
      skippedImported++;
      continue;
    }
    updates.push({
      id: l.id,
      newTitle: l.title === input.oldCode ? newCode : null,
      // Etsy'de yayinda olup senkron olan ilan, bolum/baslik degistigi icin yeniden gonderilmeli
      markDirty: l.etsyListingId !== null && l.syncStatus === "synced",
    });
  }
  return { oldCode: input.oldCode, newCode, folderName: newCode, renames, listings: { updates, skippedImported } };
}
