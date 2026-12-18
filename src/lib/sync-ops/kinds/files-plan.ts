// Izlenen Drive dosyalari (bos mockup, profil medyasi, tasarim, uretilmis mockup): SAF planlama.
import { buildPlan, type SyncKind, type SyncPlan, type SyncPlanItem } from "../types";

export type TrackedFile = {
  /** DB satir kimligi */
  dbId: string;
  label: string;
  driveFileId: string;
  /** DB'deki durum: uploaded | failed | trashed (+driveFileId = daha once eksik isaretlenmis) */
  status: string;
  /** Verilirse Drive adi buna esit olmali (uygulamanin adlandirdigi dosyalar) */
  expectedName?: string;
  /** Verilirse dosya bu klasorde olmali; null/undefined: klasor denetlenmez */
  expectedParentId?: string | null;
  /** Tasima aciklamasi (varsayilan: "Move back to expected folder.") */
  moveNote?: string;
  /** Silinecekse ayrintiyi aciklar (ornek: tum tasarim silinir). Verilmezse "kayit veritabanindan silinir." */
  deleteNote?: string;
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
        detail: `Cannot inspect file${r && typeof r === "object" && "error" in r ? ` (${r.error})` : ""}. No changes.`,
        informational: true,
      });
      continue;
    }
    if (r === "missing" || r.trashed) {
      const already = f.status === "failed" || f.status === "trashed";
      missing++;
      const where = r === "missing" ? "missing" : "in trash";
      items.push({
        id: `${f.dbId}:delete`,
        action: "delete",
        label: f.label,
        detail: `Drive: ${where}${already ? " (previously marked missing)" : ""}. ${f.deleteNote ?? "delete the database record."}`,
        payload: { ...base, ops: "delete" },
      });
      continue;
    }
    const ops: string[] = [];
    const details: string[] = [];
    if (f.status === "failed") {
      ops.push("restore");
      details.push("Found in Drive again. Mark as uploaded.");
    }
    const nameBad = f.expectedName !== undefined && r.name.trim() !== f.expectedName.trim();
    if (nameBad) {
      ops.push("rename");
      details.push(`Drive name: "${r.name}" → "${f.expectedName}".`);
    }
    const parentBad = Boolean(f.expectedParentId) && Array.isArray(r.parents) && r.parents.length > 0 && !r.parents.includes(f.expectedParentId!);
    if (parentBad) {
      ops.push("move");
      details.push(f.moveNote ?? "Move back to expected folder.");
    }
    if (ops.length === 0) {
      items.push({ id: `${f.dbId}:ok`, action: "unchanged", label: f.label, detail: "File is in the correct location." });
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
  if (missing > 0) warnings.push(`${missing} files missing or in Drive trash. Selected database records will be removed. Drive files will remain untouched.`);
  return buildPlan(input.kind, input.title, items, warnings);
}

/** Silinecek dosyalara bagli ilan gorselleri icin uyari metinleri. images: driveFileId -> ilan basliklari */
export function affectedListingWarnings(
  missingDriveIds: readonly string[],
  images: readonly { driveFileId: string; listingId: string; listingTitle: string; origin?: string }[],
): string[] {
  const wanted = new Set(missingDriveIds);
  const byListing = new Map<string, { title: string; n: number; imported: boolean }>();
  for (const im of images) {
    if (!wanted.has(im.driveFileId)) continue;
    const e = byListing.get(im.listingId) ?? { title: im.listingTitle, n: 0, imported: im.origin === "imported" };
    e.n++;
    byListing.set(im.listingId, e);
  }
  return [...byListing.values()].map((e) =>
    e.imported
      ? `Imported listing "${e.title}" will keep ${e.n} missing images.`
      : `Listing "${e.title}" will lose ${e.n} images and be marked modified if live on Etsy.`,
  );
}

export function opsOf(payload: SyncPlanItem["payload"]): Set<string> {
  return new Set((payload?.ops ?? "").split(",").filter(Boolean));
}
