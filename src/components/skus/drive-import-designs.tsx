"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { importDesignFilesAction } from "@/app/(dashboard)/sections/actions";
import { DrivePicker } from "@/components/drive/drive-picker";
import { SimpleSelect } from "@/components/profiles/form-parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { defaultImportRows, IMPORT_IMAGE_MIME_TYPES, resolveNumbering, type ImportRow } from "@/lib/uploads/import-plan";
import { DESIGN_ROLES } from "@/lib/design-roles";
import type { DesignRole } from "@/lib/uploads/naming";

const ROLES: readonly DesignRole[] = DESIGN_ROLES;

/** SKU'ya "Add design from Drive": Picker -> ad cozumleme -> (gerekirse) numara/rol atama -> kaydet. */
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
  const t = useT();
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [move, setMove] = useState(true);
  const [saving, setSaving] = useBusyState(false);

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
      else toast.success(t("skus.drive.added", { count: res.data?.added ?? 0 }));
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
        label={t("skus.drive.label")}
        title={t("skus.drive.pickerTitle")}
        mimeTypes={[...IMPORT_IMAGE_MIME_TYPES]}
        parentFolderId={folderId ?? undefined}
        maxItems={30}
        disabled={disabled}
        onPicked={(items) => {
          const imgs = items.filter((i) => (IMPORT_IMAGE_MIME_TYPES as readonly string[]).includes(i.mimeType));
          if (imgs.length < items.length) toast.error(t("skus.drive.onlyImages"));
          if (imgs.length > 0) setRows(defaultImportRows(imgs, skuCode));
        }}
      />
      <Dialog open={rows !== null} onOpenChange={(o) => !o && !saving && setRows(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("skus.drive.title", { code: skuCode })}</DialogTitle>
            <DialogDescription>
              {t("skus.drive.description", { code: skuCode })}
            </DialogDescription>
          </DialogHeader>
          <ul className="space-y-2">
            {rows?.map((r, i) => (
              <li key={r.driveFileId} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
                <span className="min-w-0 flex-1 truncate text-sm" title={r.name}>
                  {r.name}
                  {!r.recognized && <span className="ml-2 text-xs text-amber-600">{t("skus.drive.notRecognized")}</span>}
                </span>
                <Input
                  className="w-20"
                  type="number"
                  min={1}
                  max={99}
                  aria-label={t("skus.drive.numberAria")}
                  placeholder={t("skus.drive.numberPlaceholder")}
                  value={r.designNumber ?? ""}
                  onChange={(e) => patch(i, { designNumber: e.target.value ? Number(e.target.value) : null })}
                />
                <SimpleSelect
                  className="w-28"
                  value={r.role}
                  onChange={(v) => patch(i, { role: v as DesignRole })}
                  items={ROLES.map((x) => ({ value: x, label: t(`upload.roles.${x}` as TranslationKey) }))}
                />
              </li>
            ))}
          </ul>
          {numbering && !numbering.ok && <p className="text-xs text-destructive">{numbering.error}</p>}
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={move} onCheckedChange={(v) => setMove(v === true)} />
            {t("skus.drive.moveIntoFolder")}
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRows(null)} disabled={saving}>
              {t("skus.drive.cancel")}
            </Button>
            <Button type="button" onClick={() => void save()} busy={saving} disabled={saving || !numbering?.ok}>
              {saving && <Loader2 className="animate-spin" />} {t("skus.drive.add", { count: rows?.length ?? 0 })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
