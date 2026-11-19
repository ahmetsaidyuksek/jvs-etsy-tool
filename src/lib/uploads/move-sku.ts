// SKU'yu baska bolume tasima: saf plan olusturucu (DB/Drive yok). Sunucu servisi ve onizleme ayni plani kullanir.
import { SKU_MAX_LENGTH } from "@/lib/profiles/sku";
import { formatSkuCode } from "@/lib/sections/code";
import { designFileName, extensionOf, type DesignRole } from "./naming";

export type MoveSkuFile = { id: string; role: string; fileName: string; designNumber: number; driveFileId: string | null };
export type MoveSkuListing = {
  id: string;
  origin: string;
  title: string;
  syncStatus: string;
  etsyListingId: string | null;
  /** Etsy SKU alani (`<SKU KODU>-<PROFIL KODU>`, ornegin CHR-0005-CC1) */
  sku?: string | null;
};
export type MoveSkuMockup = { id: string; driveFileId: string | null; fileName: string };

/**
 * Ilanin Etsy SKU'su yeni SKU koduyla yeniden uretilir: `<ESKI KOD>-<profil kodu>[-N]` -> `<YENI KOD>-<profil kodu>[-N]`.
 * Elle degistirilmis (eski kodla baslamayan) SKU'lara dokunulmaz. Cakisma olursa -2, -3... eklenir; `taken` guncellenir.
 */
export function moveListingSku(oldCode: string, newCode: string, current: string | null | undefined, taken: Set<string>): string | null {
  if (!current || !current.startsWith(`${oldCode}-`)) return null;
  const rest = current.slice(oldCode.length + 1);
  const m = /^(.*?)(?:-(\d+))?$/.exec(rest);
  const profilePart = m?.[1] ?? rest;
  const start = m?.[2] ? Math.max(1, Number(m[2])) : 1;
  const root = `${newCode}-${profilePart}`.slice(0, SKU_MAX_LENGTH).replace(/-+$/, "");
  for (let n = start; n < start + 1000; n++) {
    const suffix = n <= 1 ? "" : `-${n}`;
    const candidate = `${root.slice(0, SKU_MAX_LENGTH - suffix.length).replace(/-+$/, "")}${suffix}`;
    if (!taken.has(candidate)) {
      taken.add(candidate);
      return candidate;
    }
  }
  return null;
}

/** Uretilmis mockup dosyasi adi `<SKU> - ...jpg`: bastaki eski kod yeni kodla degisir. */
export function renameMockupFile(oldCode: string, newCode: string, fileName: string): string | null {
  const prefix = `${oldCode} - `;
  return fileName.startsWith(prefix) ? `${newCode} - ${fileName.slice(prefix.length)}` : null;
}

export type MoveSkuPlan = {
  oldCode: string;
  newCode: string;
  /** Drive SKU klasorunun yeni adi (= yeni kod) */
  folderName: string;
  /** Adi degisecek dosyalar (zaten dogru adda olanlar yok) */
  renames: { skuFileId: string; driveFileId: string | null; from: string; to: string }[];
  /** Uretilmis mockup dosyalari: yeni ad (DB + Drive) */
  mockupRenames: { id: string; driveFileId: string | null; from: string; to: string }[];
  listings: {
    /** Bolumu guncellenecek uygulama ilanlari; newSku: Etsy SKU alani yeni kodla yeniden uretilir */
    updates: { id: string; newTitle: string | null; newSku: string | null; markDirty: boolean }[];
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
  mockups?: readonly MoveSkuMockup[];
  /** Veritabanindaki (tasinan SKU'nun ilanlari haric) tum ilan SKU'lari; cakisma onlemek icin */
  takenListingSkus?: Iterable<string>;
}): MoveSkuPlan {
  const newCode = formatSkuCode(input.targetSectionCode, input.newNumber);
  const renames: MoveSkuPlan["renames"] = [];
  for (const f of input.files) {
    const to = designFileName(newCode, f.designNumber, f.role as DesignRole, extensionOf(f.fileName));
    if (to !== f.fileName) renames.push({ skuFileId: f.id, driveFileId: f.driveFileId, from: f.fileName, to });
  }
  const mockupRenames: MoveSkuPlan["mockupRenames"] = [];
  for (const m of input.mockups ?? []) {
    const to = renameMockupFile(input.oldCode, newCode, m.fileName);
    if (to && to !== m.fileName) mockupRenames.push({ id: m.id, driveFileId: m.driveFileId, from: m.fileName, to });
  }
  const takenSkus = new Set(input.takenListingSkus ?? []);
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
      newSku: moveListingSku(input.oldCode, newCode, l.sku, takenSkus),
      // Etsy'de yayinda olup senkron olan ilan, bolum/baslik/SKU degistigi icin yeniden gonderilmeli
      markDirty: l.etsyListingId !== null && l.syncStatus === "synced",
    });
  }
  return { oldCode: input.oldCode, newCode, folderName: newCode, renames, mockupRenames, listings: { updates, skippedImported } };
}
