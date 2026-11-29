// Tarayicida hazirlanan PNG'leri yeni bir SKU olarak bolume yukler (mevcut yukleme akisi: hazirla -> Drive'a PUT -> tamamla).
// YALNIZCA istemci.
import { completeFileAction, prepareUploadAction } from "@/app/(dashboard)/tasarim-yukle/actions";
import { putFile } from "@/lib/uploads/browser";

export type ExportDesign = { blob: Blob; inkTone: "light" | "dark" | "any"; name: string };

/** Doner: olusan SKU kimligi ve kodu. Bir SKU'da en fazla 30 tasarim. */
export async function exportDesignsAsSku(sectionId: string, clientKey: string, designs: readonly ExportDesign[]): Promise<{ skuId: string; code: string | null }> {
  const list = designs.slice(0, 30);
  if (list.length === 0) throw new Error("no designs");
  const prep = await prepareUploadAction({
    origin: window.location.origin,
    skus: [
      {
        clientKey: clientKey.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 60) || "k",
        sectionId,
        designs: list.map((d, i) => ({
          clientKey: `d${i}`,
          inkTone: d.inkTone,
          originalName: d.name.slice(0, 200),
          files: [{ clientKey: `f${i}`, name: d.name.slice(0, 200), role: "front" as const, ext: "png" as const, mimeType: "image/png" as const, size: d.blob.size }],
        })),
      },
    ],
  });
  if (!prep.ok) throw new Error(prep.error);
  const sku = prep.data.skus[0];
  if (sku.error || !sku.skuId) throw new Error(sku.error ?? "SKU");
  for (let i = 0; i < sku.designs.length; i++) {
    const f = sku.designs[i].files[0];
    if (!f?.uploadUrl || !f.skuFileId) throw new Error(f?.error ?? "upload");
    const { id } = await putFile(f.uploadUrl, list[i].blob, "image/png", () => undefined);
    const done = await completeFileAction({ skuFileId: f.skuFileId, driveFileId: id });
    if (!done.ok) throw new Error(done.error);
  }
  return { skuId: sku.skuId, code: sku.code };
}
