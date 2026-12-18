// Drive klasorleri: SAF planlama. Drive durumu (remote) enjekte edilir; ag/DB erisimi yok.
import { buildPlan, type SyncPlan, type SyncPlanItem } from "../types";

export type DriveEntryKind = "root" | "section" | "sku" | "profile";

export type DriveFolderEntry = {
  kind: DriveEntryKind;
  /** DB kimligi ("root" icin sabit) */
  dbId: string;
  label: string;
  /** DB'de kayitli Drive klasor kimligi */
  folderId: string | null;
  /** Beklenen klasor adi (root icin kullanilmaz: kullanici koku yeniden adlandirabilir) */
  expectedName: string;
  /** true: klasor yoksa olusturulmali (kok ve bolumler). SKU/profil klasorleri ihtiyac aninda olusur. */
  required: boolean;
};

/** Drive'da klasorun durumu; kimlik anahtar. "missing": 404 (uygulama goremiyor / silinmis). */
export type DriveRemoteState = { name: string; trashed: boolean } | "missing" | { error: string };

const KIND_LABEL: Record<DriveEntryKind, string> = { root: "Root folder", section: "Section", sku: "SKU", profile: "the profile" };

export function planDriveFolders(input: { entries: DriveFolderEntry[]; remote: Record<string, DriveRemoteState> }): SyncPlan {
  const items: SyncPlanItem[] = [];
  const warnings: string[] = [];
  let recreates = 0;

  for (const e of input.entries) {
    const label = `${KIND_LABEL[e.kind]}: ${e.label}`;
    const base = { dbId: e.dbId, kind: e.kind };
    if (!e.folderId) {
      if (e.required) {
        items.push({
          id: `${e.kind}:${e.dbId}:create`,
          action: "create",
          label,
          detail: `No Drive folder. Create "${e.expectedName}".`,
          payload: base,
        });
      }
      continue;
    }
    const r = input.remote[e.folderId];
    if (r === undefined || (typeof r === "object" && "error" in r)) {
      items.push({
        id: `${e.kind}:${e.dbId}:check`,
        action: "mark-missing",
        label,
        detail: `Cannot inspect folder${r && typeof r === "object" && "error" in r ? ` (${r.error})` : ""}. No changes.`,
        informational: true,
      });
      continue;
    }
    if (r === "missing" || r.trashed) {
      recreates++;
      items.push({
        id: `${e.kind}:${e.dbId}:recreate`,
        action: "recreate",
        label,
        detail: `${r === "missing" ? "missing" : "in trash"} in Drive. Recreate "${e.expectedName}".`,
        payload: base,
      });
      continue;
    }
    if (e.kind !== "root" && r.name.trim() !== e.expectedName.trim()) {
      items.push({
        id: `${e.kind}:${e.dbId}:rename`,
        action: "rename",
        label,
        detail: `Rename Drive folder from "${r.name}" to "${e.expectedName}".`,
        payload: base,
      });
      continue;
    }
    items.push({ id: `${e.kind}:${e.dbId}:ok`, action: "unchanged", label, detail: "Folder location and name are correct." });
  }

  if (recreates > 0) {
    warnings.push(
      "New folders will be empty. Restore missing files from Drive trash manually.",
    );
  }
  return buildPlan("drive-folders", "Drive folders", items, warnings);
}
