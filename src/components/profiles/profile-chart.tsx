"use client";

import { useState } from "react";
import { ChartDialog, type ChartUpload } from "@/components/catalog/model-media";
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
export function ProfileChartBuilder({ models, storeName, canAdd, onUpload, onClose }: { models: ProfileChartModel[]; storeName: string; canAdd: boolean; onUpload: ChartUpload; onClose: () => void }) {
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
  return <ChartDialog key={m.key} open onOpenChange={(o) => !o && onClose()} style={m.style} colors={m.colors} canAdd={canAdd} storeName={storeName} onUpload={onUpload} picker={picker} />;
}
