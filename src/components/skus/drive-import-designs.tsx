"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { importDesignFilesAction } from "@/app/(dashboard)/bolumler/actions";
import { DrivePicker } from "@/components/drive/drive-picker";
import { SimpleSelect } from "@/components/profiles/form-parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FILE_ROLE_LABELS } from "@/lib/sections/types";
import { defaultImportRows, IMPORT_IMAGE_MIME_TYPES, resolveNumbering, type ImportRow } from "@/lib/uploads/import-plan";
import { DESIGN_ROLES } from "@/lib/design-roles";
import type { DesignRole } from "@/lib/uploads/naming";

const ROLES: readonly DesignRole[] = DESIGN_ROLES;

/** SKU'ya "Drive'dan tasarım ekle": Picker -> ad cozumleme -> (gerekirse) numara/rol atama -> kaydet. */
export function DriveImportDesigns({
  skuId,
  skuCode,
  existing,
  folderId,
  disabled,
}: {
  skuId: string;
  skuCode: string;
  /** Var olan tasarim numaralari ve yuklenmis rolleri */
  existing: { number: number; roles: DesignRole[] }[];
  folderId?: string | null;
  disabled: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [move, setMove] = useState(true);
  const [saving, setSaving] = useState(false);

  const existingMap = new Map(existing.map((e) => [e.number, new Set(e.roles)]));
  const numbering = rows ? resolveNumbering(rows, existingMap) : null;

  function patch(i: number, p: Partial<ImportRow>) {
    setRows((r) => r && r.map((x, k) => (k === i ? { ...x, ...p } : x)));
  }

  async function save() {
    if (!rows || !numbering?.ok) return;
    setSaving(true);
    try {
      const res = await importDesignFilesAction({
        skuId,
        moveIntoFolder: move,
        files: rows.map((r) => ({ driveFileId: r.driveFileId, designNumber: r.designNumber!, role: r.role })),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      if (res.warning) toast.warning(res.warning, { duration: 12000 });
      else toast.success(`${res.data?.added ?? 0} dosya eklendi.`);
      setRows(null);
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DrivePicker
        mode="files"
        label="Drive'dan tasarım ekle"
        title="Tasarım dosyalarını seçin"
        mimeTypes={[...IMPORT_IMAGE_MIME_TYPES]}
        parentFolderId={folderId ?? undefined}
        maxItems={30}
        disabled={disabled}
        onPicked={(items) => {
          const imgs = items.filter((i) => (IMPORT_IMAGE_MIME_TYPES as readonly string[]).includes(i.mimeType));
          if (imgs.length < items.length) toast.error("Yalnızca PNG/JPEG/WebP eklenebilir; diğerleri atlandı.");
          if (imgs.length > 0) setRows(defaultImportRows(imgs, skuCode));
        }}
      />
      <Dialog open={rows !== null} onOpenChange={(o) => !o && !saving && setRows(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{skuCode}: tasarım olarak ekle</DialogTitle>
            <DialogDescription>
              &quot;{skuCode} - 3.png&quot; / &quot;- arka&quot; / &quot;- kol&quot; adları otomatik tanınır; diğerleri için tasarım numarası ve rolü siz seçin.
              Yeni numaralar mevcut tasarımlardan sonra bitişik verilir; dosyalar kurala göre yeniden adlandırılır.
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {rows?.map((r, i) => (
              <li key={r.driveFileId} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
                <span className="min-w-0 flex-1 truncate text-sm" title={r.name}>
                  {r.name}
                  {!r.recognized && <span className="ml-2 text-xs text-amber-600">ad tanınmadı</span>}
                </span>
                <Input
                  className="w-20"
                  type="number"
                  min={1}
                  max={99}
                  aria-label="Tasarım numarası"
                  placeholder="No"
                  value={r.designNumber ?? ""}
                  onChange={(e) => patch(i, { designNumber: e.target.value ? Number(e.target.value) : null })}
                />
                <SimpleSelect
                  className="w-28"
                  value={r.role}
                  onChange={(v) => patch(i, { role: v as DesignRole })}
                  items={ROLES.map((x) => ({ value: x, label: FILE_ROLE_LABELS[x] }))}
                />
              </li>
            ))}
          </ul>
          {numbering && !numbering.ok && <p className="text-xs text-destructive">{numbering.error}</p>}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={move} onCheckedChange={(v) => setMove(v === true)} />
            Dosyaları SKU klasörüne taşı
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRows(null)} disabled={saving}>
              İptal
            </Button>
            <Button type="button" onClick={() => void save()} disabled={saving || !numbering?.ok}>
              {saving && <Loader2 className="animate-spin" />} Ekle ({rows?.length ?? 0})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
