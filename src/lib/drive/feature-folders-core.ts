// Ozellik klasorleri: saf yardimcilar (istemci ve sunucu ortak).

export const FEATURE_FOLDER_KINDS = ["profiles", "mockupLibrary", "catalog", "backups", "studio"] as const;
export type FeatureFolderKind = (typeof FEATURE_FOLDER_KINDS)[number];
export type FeatureFolderSetting = { id: string; name: string };

export const isFeatureFolderKind = (v: unknown): v is FeatureFolderKind => typeof v === "string" && (FEATURE_FOLDER_KINDS as readonly string[]).includes(v);

/** Ayarlar tablosu anahtari */
export const featureFolderKey = (kind: FeatureFolderKind): string => `drive_folder_${kind}`;

const ID_RE = /^[A-Za-z0-9_-]{5,200}$/;

/** Kayitli JSON -> { id, name }; bozuk/bos ise null. */
export function parseFeatureFolder(raw: string | null | undefined): FeatureFolderSetting | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object") return null;
    const { id, name } = v as { id?: unknown; name?: unknown };
    if (typeof id !== "string" || !ID_RE.test(id)) return null;
    return { id, name: typeof name === "string" && name.trim() ? name.trim().slice(0, 200) : id };
  } catch {
    return null;
  }
}
