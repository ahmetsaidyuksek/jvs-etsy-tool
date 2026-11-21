"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { importBlankMockupsAction, importProfileMediaAction, type ImportOutcome } from "@/app/(dashboard)/profiles/media-actions";
import { DrivePicker, type PickedItem } from "@/components/drive/drive-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { classifyPicked } from "@/lib/profile-media/import-plan";
import { IMAGE_MIME_TYPES, VIDEO_MIME_TYPES, type ProfileMediaState } from "@/lib/profile-media/types";
import type { ColorOption } from "@/lib/profiles/types";
import { SimpleSelect } from "./form-parts";
import { MultiSelect } from "./multi-select";
import type { MockupOptionLists } from "@/lib/profile-media/options";

function report(res: { ok: true; data: ImportOutcome } | { ok: false; error: string }, onChange: (s: ProfileMediaState) => void): boolean {
  if (!res.ok) {
    toast.error(res.error);
    return false;
  }
  onChange(res.data.state);
  const { added, errors, warnings } = res.data.result;
  if (added > 0) toast.success(`${added} dosya Drive'dan eklendi.`);
  for (const e of errors) toast.error(e);
  if (warnings.length > 0) toast.warning(warnings.join(" · "), { duration: 12000 });
  return true;
}

/** Sabit foto/video: Picker ile secilen dosyalar dogrudan kaydedilir ve profil klasorune tasinir. */
export function DriveImportMedia({
  profileId,
  folderId,
  disabled,
  onChange,
}: {
  profileId: string;
  folderId?: string | null;
  disabled: boolean;
  onChange: (s: ProfileMediaState) => void;
}) {
  const [busy, setBusy] = useState(false);
  async function picked(items: PickedItem[]) {
    setBusy(true);
    try {
      const ok = items.filter((i) => classifyPicked(i.mimeType, i.sizeBytes).kind !== "rejected");
      if (ok.length < items.length) toast.error(`${items.length - ok.length} dosya desteklenmeyen türde; atlandı.`);
      if (ok.length === 0) return;
      report(await importProfileMediaAction({ profileId, moveIntoFolder: true, driveFileIds: ok.map((i) => i.id) }), onChange);
    } finally {
      setBusy(false);
    }
  }
  return (
    <DrivePicker
      mode="files"
      label="Drive'dan ekle"
      title="Sabit fotoğraf / video seçin"
      mimeTypes={[...IMAGE_MIME_TYPES.filter((m) => m !== "image/webp"), ...VIDEO_MIME_TYPES]}
      parentFolderId={folderId ?? undefined}
      maxItems={20}
      disabled={disabled || busy}
      onPicked={(items) => void picked(items)}
    />
  );
}

type Row = { item: PickedItem; colorValue: string; genders: string[]; placements: string[]; views: string[]; viewNote: string };

/** Bos mockup: Picker sonrasi her dosya icin renk + gorunum atanir (varsayilan: ilk renk). */
export function DriveImportMockups({
  profileId,
  folderId,
  colors,
  options,
  disabled,
  onChange,
}: {
  options: MockupOptionLists;
  profileId: string;
  folderId?: string | null;
  colors: ColorOption[];
  disabled: boolean;
  onChange: (s: ProfileMediaState) => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [move, setMove] = useState(true);
  const [saving, setSaving] = useState(false);

  function patch(i: number, p: Partial<Row>) {
    setRows((r) => r && r.map((x, k) => (k === i ? { ...x, ...p } : x)));
  }

  async function save() {
    if (!rows) return;
    setSaving(true);
    try {
      const res = await importBlankMockupsAction({
        profileId,
        moveIntoFolder: move,
        files: rows.map((r) => ({ driveFileId: r.item.id, colorValue: r.colorValue, genders: r.genders, placements: r.placements, views: r.views, viewNote: r.viewNote.trim() })),
      });
      if (report(res, onChange)) setRows(null);
    } finally {
      setSaving(false);
    }
  }

  const invalid = rows?.some((r) => !r.colorValue) ?? false;
  return (
    <>
      <DrivePicker
        mode="files"
        label="Drive'dan ekle"
        title="Boş mockup görsellerini seçin"
        mimeTypes={[...IMAGE_MIME_TYPES]}
        parentFolderId={folderId ?? undefined}
        maxItems={30}
        disabled={disabled || colors.length === 0}
        onPicked={(items) => {
          const imgs = items.filter((i) => classifyPicked(i.mimeType, i.sizeBytes).kind !== "rejected" && !i.mimeType.startsWith("video/"));
          if (imgs.length < items.length) toast.error("Yalnızca görsel dosyaları eklenebilir; diğerleri atlandı.");
          if (imgs.length === 0) return;
          setRows(imgs.map((item) => ({ item, colorValue: colors[0]?.value ?? "", genders: [], placements: [], views: [], viewNote: "" })));
        }}
      />
      <Dialog open={rows !== null} onOpenChange={(o) => !o && !saving && setRows(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Boş mockup olarak ekle</DialogTitle>
            <DialogDescription>Her dosya için profil rengini seçin; cinsiyet, tasarım yeri, görünüm ve açıklama isteğe bağlıdır. Baskı kutularını sonra düzenleyebilirsiniz.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {rows?.map((r, i) => (
              <li key={r.item.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
                <span className="min-w-0 flex-1 truncate text-sm" title={r.item.name}>
                  {r.item.name}
                </span>
                <SimpleSelect
                  className="w-40"
                  value={r.colorValue}
                  onChange={(v) => patch(i, { colorValue: v })}
                  items={colors.map((c) => ({ value: c.value, label: c.value }))}
                />
                <MultiSelect className="w-32" placeholder="Cinsiyet" value={r.genders} onChange={(v) => patch(i, { genders: v })} options={options.genders} />
                <MultiSelect className="w-36" placeholder="Tasarım yeri" value={r.placements} onChange={(v) => patch(i, { placements: v })} options={options.placements} />
                <MultiSelect className="w-32" placeholder="Görünüm" value={r.views} onChange={(v) => patch(i, { views: v })} options={options.views} />
                <Input className="w-40" value={r.viewNote} maxLength={40} placeholder="Açıklama (isteğe bağlı)" aria-label="Açıklama" onChange={(e) => patch(i, { viewNote: e.target.value })} />
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={move} onCheckedChange={(v) => setMove(v === true)} />
            Dosyaları profilin &quot;Boş mockuplar&quot; klasörüne taşı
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
