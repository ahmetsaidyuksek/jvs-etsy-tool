"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { importLibraryMockupsAction } from "@/app/(dashboard)/mockup-templates/actions";
import { DrivePicker, type PickedItem } from "@/components/drive/drive-picker";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n/client";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { classifyPicked } from "@/lib/profile-media/import-plan";
import { IMAGE_MIME_TYPES } from "@/lib/profile-media/types";
import type { LibraryState, MockupColorDTO } from "@/lib/mockup-library/types";
import { EMPTY_FIELDS, MockupFields, type MockupFieldsValue, type MockupFormOptions } from "./mockup-fields";

type Row = { item: PickedItem; fields: MockupFieldsValue };

/** Drive Picker ile secilen gorsellerden kutuphane mockup'lari: her dosya icin ayni 6 alan; dosyalar "Blank Mockups" klasorune tasinir/adlandirilir. */
export function DriveImportLibrary({
  colors,
  options,
  defaults,
  disabled,
  onState,
}: {
  colors: MockupColorDTO[];
  options: MockupFormOptions;
  /** Yukleme satirindaki secimler (yeni dosyalar icin baslangic degerleri) */
  defaults: MockupFieldsValue;
  disabled: boolean;
  onState: (s: LibraryState) => void;
}) {
  const t = useT();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [move, setMove] = useState(true);
  const [saving, setSaving] = useBusyState(false);

  function patch(i: number, fields: MockupFieldsValue) {
    setRows((r) => r && r.map((x, k) => (k === i ? { ...x, fields } : x)));
  }

  async function save() {
    if (!rows) return;
    setSaving(true);
    try {
      const res = await importLibraryMockupsAction({
        moveIntoFolder: move,
        files: rows.map((r) => ({
          driveFileId: r.item.id,
          colorId: r.fields.colorId,
          garmentType: r.fields.garmentType,
          modelIds: r.fields.modelIds,
          ageGroup: r.fields.ageGroup,
          angle: r.fields.angle,
          categories: r.fields.categories,
          themes: r.fields.themes,
          genders: r.fields.genders,
          placements: r.fields.placements,
          views: r.fields.views,
          viewNote: r.fields.viewNote.trim(),
        })),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onState(res.data.state);
      const { added, errors, warnings } = res.data.result;
      if (added > 0) toast.success(t("mlib.import.added", { count: added }));
      for (const e of errors) toast.error(e);
      if (warnings.length > 0) toast.warning(warnings.join(" · "), { duration: 12000 });
      if (errors.length === 0) setRows(null);
    } finally {
      setSaving(false);
    }
  }

  const invalid = rows?.some((r) => !r.fields.colorId) ?? false;
  return (
    <>
      <DrivePicker
        mode="files"
        label={t("mlib.import.pickerLabel")}
        title={t("mlib.import.pickerTitle")}
        mimeTypes={[...IMAGE_MIME_TYPES]}
        maxItems={30}
        disabled={disabled || colors.length === 0}
        onPicked={(items) => {
          const imgs = items.filter((i) => classifyPicked(i.mimeType, i.sizeBytes).kind !== "rejected" && !i.mimeType.startsWith("video/"));
          if (imgs.length < items.length) toast.error(t("mlib.import.onlyImages"));
          if (imgs.length === 0) return;
          setRows(imgs.map((item) => ({ item, fields: { ...EMPTY_FIELDS, ...defaults, colorId: defaults.colorId || (colors[0]?.id ?? "") } })));
        }}
      />
      <Dialog open={rows !== null} onOpenChange={(o) => !o && !saving && setRows(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle>{t("mlib.import.dialogTitle")}</DialogTitle>
            <DialogDescription>{t("mlib.import.dialogDescription")}</DialogDescription>
          </DialogHeader>
          <ul className="space-y-3">
            {rows?.map((r, i) => (
              <li key={r.item.id} className="space-y-2 rounded-lg border p-3">
                <p className="truncate text-sm font-medium" title={r.item.name}>
                  {r.item.name}
                </p>
                <MockupFields idPrefix={`imp-${i}`} value={r.fields} onChange={(f) => patch(i, f)} colors={colors} options={options} />
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={move} onCheckedChange={(v) => setMove(v === true)} />
            {t("mlib.import.moveIntoFolder")}
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRows(null)} disabled={saving}>
              {t("mlib.import.cancel")}
            </Button>
            <Button type="button" onClick={() => void save()} busy={saving} disabled={saving || invalid}>
              {saving && <Loader2 className="animate-spin" />} {t("mlib.import.submit", { count: rows?.length ?? 0 })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
