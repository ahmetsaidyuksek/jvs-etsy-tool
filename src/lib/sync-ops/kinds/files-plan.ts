// Izlenen Drive dosyalari (bos mockup, profil medyasi, tasarim, uretilmis mockup): SAF planlama.
import { buildPlan, type SyncKind, type SyncPlan, type SyncPlanItem } from "../types";

export type TrackedFile = {
  /** DB satir kimligi */
  dbId: string;
  label: string;
  driveFileId: string;
  /** DB'deki durum: uploaded | failed (+driveFileId = daha once eksik isaretlenmis) */
  status: string;
  /** Verilirse Drive adi buna esit olmali (uygulamanin adlandirdigi dosyalar) */
  expectedName?: string;
  /** Verilirse dosya bu klasorde olmali; null/undefined: klasor denetlenmez */
  expectedParentId?: string | null;
};

export type RemoteFileState = { name: string; trashed: boolean; parents?: string[] } | "missing" | { error: string };

export type FilesPlanInput = {
  kind: SyncKind;
  title: string;
  files: TrackedFile[];
  remote: Record<string, RemoteFileState>;
  /** Eksik bulunan dosyaya ozel ek uyarilar (ornek: etkilenen taslak ilanlar) */
  extraWarnings?: string[];
};

export function planTrackedFiles(input: FilesPlanInput): SyncPlan {
  const items: SyncPlanItem[] = [];
  const warnings: string[] = [...(input.extraWarnings ?? [])];
  let missing = 0;

  for (const f of input.files) {
    const r = input.remote[f.driveFileId];
    const base = { dbId: f.dbId };
    if (r === undefined || (typeof r === "object" && "error" in r)) {
      items.push({
        id: `${f.dbId}:check`,
        action: "mark-missing",
        label: f.label,
        detail: `Dosya denetlenemedi${r && typeof r === "object" && "error" in r ? ` (${r.error})` : ""}; değiştirilmez.`,
        informational: true,
      });
      continue;
    }
    if (r === "missing" || r.trashed) {
      const already = f.status === "failed";
      if (already) {
        items.push({
          id: `${f.dbId}:still-missing`,
          action: "mark-missing",
          label: f.label,
          detail: `Drive'da ${r === "missing" ? "bulunamıyor" : "çöpte"} (zaten eksik işaretli).`,
          informational: true,
        });
      } else {
        missing++;
        items.push({
          id: `${f.dbId}:missing`,
          action: "mark-missing",
          label: f.label,
          detail: `Drive'da ${r === "missing" ? "bulunamıyor" : "çöpte"}; eksik olarak işaretlenir (kayıt silinmez).`,
          payload: { ...base, ops: "missing" },
        });
      }
      continue;
    }
    const ops: string[] = [];
    const details: string[] = [];
    if (f.status === "failed") {
      ops.push("restore");
      details.push("Drive'da yeniden bulundu; yüklendi olarak işaretlenir.");
    }
    const nameBad = f.expectedName !== undefined && r.name.trim() !== f.expectedName.trim();
    if (nameBad) {
      ops.push("rename");
      details.push(`Drive adı "${r.name}" → "${f.expectedName}".`);
    }
    const parentBad = Boolean(f.expectedParentId) && Array.isArray(r.parents) && r.parents.length > 0 && !r.parents.includes(f.expectedParentId!);
    if (parentBad) {
      ops.push("move");
      details.push("Beklenen klasörde değil; geri taşınır.");
    }
    if (ops.length === 0) {
      items.push({ id: `${f.dbId}:ok`, action: "unchanged", label: f.label, detail: "Dosya yerinde ve doğru." });
      continue;
    }
    items.push({
      id: `${f.dbId}:fix`,
      action: nameBad ? "rename" : "update",
      label: f.label,
      detail: details.join(" "),
      payload: { ...base, ops: ops.join(",") },
    });
  }
  if (missing > 0) warnings.push(`${missing} dosya Drive'da yok. Kayıtlar silinmez; "eksik" olarak işaretlenir ve yeniden yükleyebilirsiniz.`);
  return buildPlan(input.kind, input.title, items, warnings);
}

/** Eksik dosyalara bagli taslak ilan gorselleri icin uyari metinleri. images: driveFileId -> ilan basliklari */
export function affectedListingWarnings(
  missingDriveIds: readonly string[],
  images: readonly { driveFileId: string; listingId: string; listingTitle: string }[],
): string[] {
  const wanted = new Set(missingDriveIds);
  const byListing = new Map<string, { title: string; n: number }>();
  for (const im of images) {
    if (!wanted.has(im.driveFileId)) continue;
    const e = byListing.get(im.listingId) ?? { title: im.listingTitle, n: 0 };
    e.n++;
    byListing.set(im.listingId, e);
  }
  return [...byListing.values()].map((e) => `Taslak "${e.title}" ilanının ${e.n} görseli Drive'da yok.`);
}

export function opsOf(payload: SyncPlanItem["payload"]): Set<string> {
  return new Set((payload?.ops ?? "").split(",").filter(Boolean));
}
