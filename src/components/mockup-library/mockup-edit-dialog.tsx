"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CopyCheck, Loader2 } from "lucide-react";
import { applyBoxesToLibraryAction, updateLibraryMockupAction } from "@/app/(dashboard)/mockup-templates/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n/client";
import { MockupBoxEditor } from "@/components/profiles/mockup-box-editor";
import type { PrintArea } from "@/lib/mockups/geometry";
import { mediaThumbUrl } from "@/lib/profile-media/client";
import { suggestPlacements } from "@/lib/profile-media/options";
import type { LibraryMockupDTO, LibraryState, MockupColorDTO } from "@/lib/mockup-library/types";
import { cn } from "@/lib/utils";
import { personsFor } from "@/lib/mockups/persons";
import { MockupFields, type MockupFieldsValue, type MockupFormOptions } from "./mockup-fields";

/** "Apply boxes to other mockups": kütüphanede seçilen mockup'ların kutuları, düzenlenen kutularla DEĞİŞTİRİLİR (onaylı). */
function ApplyBoxesDialog({
  source,
  areas,
  others,
  onClose,
  onApplied,
}: {
  source: LibraryMockupDTO;
  areas: PrintArea[];
  others: LibraryMockupDTO[];
  onClose: () => void;
  onApplied: (s: LibraryState) => void;
}) {
  const t = useT();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useBusyState(false);
  const withBoxes = others.filter((m) => picked.has(m.id) && m.printAreas.length > 0).length;

  function toggle(id: string, on: boolean) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function apply() {
    setBusy(true);
    const res = await applyBoxesToLibraryAction(source.id, areas, [...picked]);
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(t("mlib.edit.applied", { count: res.data.updated }));
    onApplied(res.data.state);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="apply-boxes-dialog">
        <DialogHeader>
          <DialogTitle>{t("mlib.edit.applyTitle")}</DialogTitle>
          <DialogDescription>
            {t("mlib.edit.applyDescription", { count: areas.length })}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">{t("mlib.edit.selectedCount", { count: picked.size })}</span>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="xs" onClick={() => setPicked(new Set(others.map((m) => m.id)))} disabled={busy}>
              {t("mlib.edit.selectAll")}
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={() => setPicked(new Set())} disabled={busy}>
              {t("mlib.edit.clear")}
            </Button>
          </div>
        </div>
        <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border p-2">
          {others.map((m) => (
            <li key={m.id}>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={picked.has(m.id)} disabled={busy} onChange={(e) => toggle(m.id, e.target.checked)} />
                <span className="truncate">{[m.colorName, m.garmentType, ...m.genders, ...m.placements, ...m.views, ...(m.viewNote ? [m.viewNote] : [])].filter(Boolean).join(" · ")}</span>
                <span className={cn("ml-auto shrink-0 text-xs", m.printAreas.length === 0 ? "text-muted-foreground" : "")}>{t("mlib.edit.boxCount", { count: m.printAreas.length })}</span>
              </label>
            </li>
          ))}
        </ul>
        {withBoxes > 0 && (
          <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> {t("mlib.edit.replaceWarning", { count: withBoxes })}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("mlib.edit.cancel")}
          </Button>
          <Button type="button" onClick={() => void apply()} busy={busy} disabled={busy || picked.size === 0} data-testid="apply-boxes-confirm">
            {busy && <Loader2 className="animate-spin" />} {t("mlib.edit.apply", { count: picked.size })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const same = (a: string[], b: string[]) => JSON.stringify(a) === JSON.stringify(b);

export function MockupEditDialog({
  mockup,
  others,
  colors,
  options,
  onClose,
  onSaved,
  onApplied,
}: {
  mockup: LibraryMockupDTO;
  /** Kütüphanedeki diğer mockup'lar (kutu kopyalama hedefleri) */
  others: LibraryMockupDTO[];
  colors: MockupColorDTO[];
  options: MockupFormOptions;
  onClose: () => void;
  onSaved: (s: LibraryState) => void;
  /** Kutular başka mockup'lara uygulandı (editör açık kalır) */
  onApplied: (s: LibraryState) => void;
}) {
  const t = useT();
  const [applyOpen, setApplyOpen] = useState(false);
  const [areas, setAreas] = useState<PrintArea[]>(mockup.printAreas);
  const [fields, setFields] = useState<MockupFieldsValue>({
    colorId: mockup.colorId,
    garmentType: mockup.garmentType,
    modelIds: mockup.modelIds,
    ageGroup: mockup.ageGroup,
    angle: mockup.angle,
    categories: mockup.categories,
    themes: mockup.themes,
    genders: mockup.genders,
    placements: mockup.placements,
    views: mockup.views,
    viewNote: mockup.viewNote,
  });
  const [saving, setSaving] = useBusyState(false);
  const dirty =
    fields.colorId !== mockup.colorId ||
    fields.garmentType !== mockup.garmentType ||
    !same(fields.modelIds, mockup.modelIds) ||
    fields.ageGroup !== mockup.ageGroup ||
    fields.angle !== mockup.angle ||
    !same(fields.categories, mockup.categories) ||
    !same(fields.themes, mockup.themes) ||
    !same(fields.genders, mockup.genders) ||
    !same(fields.placements, mockup.placements) ||
    !same(fields.views, mockup.views) ||
    fields.viewNote.trim() !== mockup.viewNote ||
    JSON.stringify(areas) !== JSON.stringify(mockup.printAreas);

  async function save() {
    setSaving(true);
    const res = await updateLibraryMockupAction(mockup.id, { ...fields, viewNote: fields.viewNote.trim(), printAreas: areas });
    setSaving(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(t("mlib.edit.saved"));
    onSaved(res.data);
  }

  const profiles = mockup.linkedProfiles;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-6xl" data-testid="mockup-dialog">
        <DialogHeader>
          <DialogTitle>{t("mlib.edit.title")}</DialogTitle>
          <DialogDescription>
            {t("mlib.edit.description")}
            {profiles.length > 0 ? t("mlib.edit.linkedProfiles", { names: profiles.map((p) => p.name).join(", ") }) : t("mlib.edit.notLinked")}
          </DialogDescription>
        </DialogHeader>
        <MockupFields
          idPrefix="edit"
          value={fields}
          onChange={setFields}
          colors={colors}
          options={options}
          keep={{ garmentType: mockup.garmentType, genders: mockup.genders, placements: mockup.placements, views: mockup.views }}
         
          placementExtra={
            <button
              type="button"
              className="text-xs text-primary hover:underline disabled:opacity-50"
              disabled={areas.length === 0}
              onClick={() => setFields((f) => ({ ...f, placements: suggestPlacements(areas.map((a) => a.role), [...new Set((options.models ?? []).filter((md) => !fields.modelIds.length || fields.modelIds.includes(md.id)).flatMap((md) => md.printPlaces))]) }))}
              data-testid="suggest-placements"
            >
              {t("mlib.edit.suggestFromBoxes")}
            </button>
          }
        />
        <MockupBoxEditor imageUrl={mediaThumbUrl(mockup.id, 1600)} fallbackAspect={mockup.width && mockup.height ? mockup.width / mockup.height : 0.8} areas={areas} onChange={setAreas} viewLabel={fields.views.join(" ")} persons={personsFor(fields.categories)} />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="sm:mr-auto"
            onClick={() => setApplyOpen(true)}
            disabled={saving || others.length === 0}
            title={others.length === 0 ? t("mlib.edit.noOthers") : t("mlib.edit.copyTitle")}
            data-testid="apply-boxes"
          >
            <CopyCheck /> {t("mlib.edit.applyTitle")}
          </Button>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {dirty ? t("mlib.edit.cancel") : t("mlib.edit.close")}
          </Button>
          <Button type="button" onClick={() => void save()} busy={saving} disabled={saving || !dirty || !fields.colorId} data-testid="save-boxes">
            {saving ? t("mlib.edit.saving") : t("mlib.edit.save")}
          </Button>
        </DialogFooter>
        {applyOpen && <ApplyBoxesDialog source={mockup} areas={areas} others={others} onClose={() => setApplyOpen(false)} onApplied={onApplied} />}
      </DialogContent>
    </Dialog>
  );
}
