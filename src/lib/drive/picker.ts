// Google Picker icin saf yardimcilar (sunucu/istemci ortak; test edilebilir).

export type PickedItem = {
  id: string;
  name: string;
  mimeType: string;
  parentId?: string;
  sizeBytes?: number;
};

export type PickerConfig = { apiKey: string; projectNumber: string };

/** Ortam degiskenlerinden Picker ayari; biri eksikse null. (NEXT_PUBLIC_* degerleri derleme sirasinda gomulur.) */
export function getPickerConfig(env: {
  apiKey?: string | undefined;
  projectNumber?: string | undefined;
}): PickerConfig | null {
  const apiKey = env.apiKey?.trim();
  const projectNumber = env.projectNumber?.trim();
  if (!apiKey || !projectNumber) return null;
  return { apiKey, projectNumber };
}

export const PICKER_NOT_CONFIGURED_HINT =
  "Google Picker ayarlı değil (Ayarlar → Drive bölümündeki adımlara bakın)";

type RawDoc = {
  id?: unknown;
  name?: unknown;
  mimeType?: unknown;
  parentId?: unknown;
  sizeBytes?: unknown;
};

/** Picker geri cagrisinin yanitini secilen ogelere cevirir; iptal/bos ise null. */
export function mapPickerResponse(data: unknown): PickedItem[] | null {
  if (!data || typeof data !== "object") return null;
  const d = data as { action?: unknown; docs?: unknown };
  if (d.action !== "picked" || !Array.isArray(d.docs)) return null;
  const items: PickedItem[] = [];
  for (const raw of d.docs as RawDoc[]) {
    if (!raw || typeof raw.id !== "string" || !raw.id) continue;
    const size = typeof raw.sizeBytes === "number" ? raw.sizeBytes : Number(raw.sizeBytes);
    items.push({
      id: raw.id,
      name: typeof raw.name === "string" ? raw.name : "",
      mimeType: typeof raw.mimeType === "string" ? raw.mimeType : "",
      ...(typeof raw.parentId === "string" && raw.parentId ? { parentId: raw.parentId } : {}),
      ...(raw.sizeBytes !== undefined && raw.sizeBytes !== null && raw.sizeBytes !== "" && Number.isFinite(size)
        ? { sizeBytes: size }
        : {}),
    });
  }
  return items.length > 0 ? items : null;
}
