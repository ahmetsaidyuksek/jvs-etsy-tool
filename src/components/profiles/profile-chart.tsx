"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChartDialog, type ChartMockupSave, type ChartUpload } from "@/components/catalog/model-media";
import { completeChartMockupAction, failLibraryUploadAction, prepareChartMockupAction } from "@/app/(dashboard)/bos-mockuplar/actions";
import { putFile } from "@/lib/uploads/browser";
import { SingleSelect } from "@/components/profiles/multi-select";
import { Label } from "@/components/ui/label";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { useT } from "@/lib/i18n/client";

/** Profilin bagli katalog modeli: chart icin olculer/bedenler modelden, renkler profilde secili olanlardan. */
export type ProfileChartModel = { key: string; label: string; style: CatalogStyle; colors: SharedColorDTO[] };

/**
 * Profil "Gorseller" bolumunde chart olusturucu: modeller sayfasindakiyle ayni arac; cok modelli profilde
 * once model secilir. Uretilen PNG profilin sabit fotograflarina eklenir.
 */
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

export function ProfileChartBuilder({ profileId, models, storeName, canAdd, onUpload, onClose }: { profileId: string; models: ProfileChartModel[]; storeName: string; canAdd: boolean; onUpload: ChartUpload; onClose: () => void }) {
  const t = useT();
  const [idx, setIdx] = useState(0);
  const m = models[Math.min(idx, models.length - 1)];
  if (!m) return null;
  const picker =
    models.length > 1 ? (
      <div className="flex flex-wrap items-center gap-2" data-testid="profile-chart-model">
        <Label className="text-sm">{t("ctlg.chart.modelPick")}</Label>
        <SingleSelect className="w-96 max-w-full" value={String(idx)} onChange={(v) => setIdx(Number(v) || 0)} options={models.map((x, i) => ({ value: String(i), label: x.label }))} />
      </div>
    ) : null;
  // Model degisince olusturucu kendi varsayilanlariyla (alt baslik, bedenler, detaylar) yeniden kurulur.
  return <ChartDialog key={m.key} open onOpenChange={(o) => !o && onClose()} style={m.style} colors={m.colors} canAdd={canAdd} storeName={storeName} onUpload={onUpload} picker={picker} onSaveMockup={chartMockupSaver(profileId)} />;
}
