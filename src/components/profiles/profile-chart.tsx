"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { ChartDialog, type ChartMockupSave, type ChartUpload } from "@/components/catalog/model-media";
import { completeChartMockupAction, failLibraryUploadAction, prepareChartMockupAction } from "@/app/(dashboard)/bos-mockuplar/actions";
import { putFile } from "@/lib/uploads/browser";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import type { CatalogStyle } from "@/lib/brand-catalog/types";

/** Profilin bagli katalog modeli: olculer/bedenler modelden (profilde sunulanlar), renkler profilde secili olanlardan. */
export type ProfileChartModel = { key: string; label: string; style: CatalogStyle; colors: SharedColorDTO[] };

/** Renk chart'i -> kutuphanede bos mockup (her renge baski kutusu) + profile baglanti. */
function chartMockupSaver(profileId: string): ChartMockupSave {
  return async (blob, title, size, boxes) => {
    const prep = await prepareChartMockupAction({ origin: window.location.origin, name: `${title}.png`, size: blob.size, width: size.width, height: size.height, colorNames: boxes.map((b) => b.color) });
    if (!prep.ok) {
      toast.error(prep.error);
      return false;
    }
    try {
      const { id } = await putFile(prep.data.uploadUrl, blob, "image/png", () => undefined);
      const done = await completeChartMockupAction({ id: prep.data.id, driveFileId: id, profileId, boxes: boxes.map(({ x, y, w, h }) => ({ x, y, w, h })) });
      if (!done.ok) {
        toast.error(done.error);
        return false;
      }
      return true;
    } catch (err) {
      await failLibraryUploadAction(prep.data.id);
      toast.error(err instanceof Error ? err.message : "Yükleme başarısız.");
      return false;
    }
  };
}

const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];

/**
 * Profilin tum modellerinin TOPLAMI: renkler (birlesim), bedenler, kumas/kalip/ozellik/bakim bilgileri.
 * Beden tablosu disindaki chart'lar (renk, bakim, siparis, detaylar) bundan cizilir.
 */
function combine(models: ProfileChartModel[]): { style: CatalogStyle; colors: SharedColorDTO[] } {
  const first = models[0].style;
  if (models.length === 1) return { style: first, colors: models[0].colors };
  const colors: SharedColorDTO[] = [];
  const seen = new Set<string>();
  for (const m of models)
    for (const c of m.colors) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      colors.push(c);
    }
  const st = models.map((m) => m.style);
  const style: CatalogStyle = {
    ...first,
    key: "profile",
    brand: uniq(st.map((s) => s.brand)).join(" / "),
    style: uniq(st.map((s) => s.style)).join(" / "),
    name: uniq(st.map((s) => s.kind || s.name)).join(" / "),
    sizes: uniq(st.flatMap((s) => s.sizes)),
    sizeChart: {},
    fabric: uniq(st.map((s) => s.fabric)).join("\n"),
    fit: uniq(st.map((s) => s.fit)).join(" / "),
    features: uniq(st.flatMap((s) => s.features.split(/\r?\n|;/))).join("\n"),
    care: uniq(st.map((s) => s.care)).join(" "),
  };
  return { style, colors };
}

/**
 * Profil "Gorseller" bolumunde chart olusturucu (modellerdekiyle ayni arac). Beden tablosu modele ozeldir (secilir);
 * renk, bakim, siparis ve detay chart'lari profilin tum modellerinin toplamidir. Yalnizca profilde olan degerler gelir.
 */
export function ProfileChartBuilder({ profileId, models, storeName, canAdd, onUpload, onClose }: { profileId: string; models: ProfileChartModel[]; storeName: string; canAdd: boolean; onUpload: ChartUpload; onClose: () => void }) {
  const all = useMemo(() => (models.length ? combine(models) : null), [models]);
  if (!all) return null;
  return (
    <ChartDialog
      open
      onOpenChange={(o) => !o && onClose()}
      style={all.style}
      colors={all.colors}
      canAdd={canAdd}
      storeName={storeName}
      onUpload={onUpload}
      onSaveMockup={chartMockupSaver(profileId)}
      sizeModels={models.map((m) => ({ key: m.key, label: m.label, style: m.style }))}
    />
  );
}
