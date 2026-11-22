"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { importLibraryMockupsAction } from "@/app/(dashboard)/bos-mockuplar/actions";
import { DrivePicker, type PickedItem } from "@/components/drive/drive-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { classifyPicked } from "@/lib/profile-media/import-plan";
import type { MockupOptionLists } from "@/lib/profile-media/options";
import { IMAGE_MIME_TYPES } from "@/lib/profile-media/types";
import type { LibraryState, MockupColorDTO, Shade } from "@/lib/mockup-library/types";
import { EMPTY_FIELDS, MockupFields, type MockupFieldsValue } from "./mockup-fields";

type Row = { item: PickedItem; fields: MockupFieldsValue };

/** Drive Picker ile secilen gorsellerden kutuphane mockup'lari: her dosya icin ayni 6 alan; dosyalar "Boş Mockuplar" klasorune tasinir/adlandirilir. */
export function DriveImportLibrary({
  colors,
  options,
  defaults,
  disabled,
  onState,
  onNewColor,
}: {
  colors: MockupColorDTO[];
  options: MockupOptionLists;
  /** Yukleme satirindaki secimler (yeni dosyalar icin baslangic degerleri) */
  defaults: MockupFieldsValue;
  disabled: boolean;
  onState: (s: LibraryState) => void;
  onNewColor: (name: string, shade: Shade) => Promise<string | null>;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [move, setMove] = useState(true);
  const [saving, setSaving] = useState(false);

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
      if (added > 0) toast.success(`${added} dosya Drive'dan eklendi.`);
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
        label="Drive'dan ekle"
        title="Boş mockup görsellerini seçin"
        mimeTypes={[...IMAGE_MIME_TYPES]}
        maxItems={30}
        disabled={disabled || colors.length === 0}
        onPicked={(items) => {
          const imgs = items.filter((i) => classifyPicked(i.mimeType, i.sizeBytes).kind !== "rejected" && !i.mimeType.startsWith("video/"));
          if (imgs.length < items.length) toast.error("Yalnızca görsel dosyaları eklenebilir; diğerleri atlandı.");
          if (imgs.length === 0) return;
          setRows(imgs.map((item) => ({ item, fields: { ...EMPTY_FIELDS, ...defaults, colorId: defaults.colorId || (colors[0]?.id ?? "") } })));
        }}
      />
      <Dialog open={rows !== null} onOpenChange={(o) => !o && !saving && setRows(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-6xl">
          <DialogHeader>
            <DialogTitle>Boş mockup olarak ekle</DialogTitle>
            <DialogDescription>Her dosya için renk seçin; tişört türü, cinsiyet, tasarım yeri, görünüm ve açıklama isteğe bağlıdır. Baskı kutularını sonra düzenleyebilirsiniz.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-3">
            {rows?.map((r, i) => (
              <li key={r.item.id} className="space-y-2 rounded-lg border p-3">
                <p className="truncate text-sm font-medium" title={r.item.name}>
                  {r.item.name}
                </p>
                <MockupFields idPrefix={`imp-${i}`} value={r.fields} onChange={(f) => patch(i, f)} colors={colors} options={options} onNewColor={onNewColor} />
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={move} onCheckedChange={(v) => setMove(v === true)} />
            Dosyaları Drive&apos;daki &quot;Boş Mockuplar&quot; klasörüne taşı
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRows(null)} disabled={saving}>
              İptal
            </Button>
            <Button type="button" onClick={() => void save()} disabled={saving || invalid}>
              {saving && <Loader2 className="animate-spin" />} Ekle ({rows?.length ?? 0})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
