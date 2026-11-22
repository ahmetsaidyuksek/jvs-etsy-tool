"use client";

import { useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CopyCheck, Loader2 } from "lucide-react";
import { applyBoxesToLibraryAction, updateLibraryMockupAction } from "@/app/(dashboard)/bos-mockuplar/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MockupBoxEditor } from "@/components/profiles/mockup-box-editor";
import type { PrintArea } from "@/lib/mockups/geometry";
import { mediaThumbUrl } from "@/lib/profile-media/client";
import { suggestPlacements, type MockupOptionLists } from "@/lib/profile-media/options";
import type { LibraryMockupDTO, LibraryState, MockupColorDTO, Shade } from "@/lib/mockup-library/types";
import { cn } from "@/lib/utils";
import { MockupFields, type MockupFieldsValue } from "./mockup-fields";

/** "Kutuları diğer mockup'lara uygula": kütüphanede seçilen mockup'ların kutuları, düzenlenen kutularla DEĞİŞTİRİLİR (onaylı). */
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
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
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
    toast.success(`Kutular ${res.data.updated} mockup'a uygulandı.`);
    onApplied(res.data.state);
    onClose();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="apply-boxes-dialog">
        <DialogHeader>
          <DialogTitle>Kutuları diğer mockup&apos;lara uygula</DialogTitle>
          <DialogDescription>
            Şu an editördeki {areas.length} kutu (rol, açı, şekil, gölge, boyut ve hizalama dahil; kaydedilmemiş değişiklikler de) kütüphanede seçtiğiniz mockup&apos;lara kopyalanır. Koordinatlar oransal olduğu için aynı çekim düzenindeki fotoğraflarda doğrudan oturur.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">{picked.size} seçili</span>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" size="xs" onClick={() => setPicked(new Set(others.map((m) => m.id)))} disabled={busy}>
              Tümünü seç
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={() => setPicked(new Set())} disabled={busy}>
              Temizle
            </Button>
          </div>
        </div>
        <ul className="max-h-64 space-y-1 overflow-y-auto rounded-lg border p-2">
          {others.map((m) => (
            <li key={m.id}>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={picked.has(m.id)} disabled={busy} onChange={(e) => toggle(m.id, e.target.checked)} />
                <span className="truncate">{[m.colorName, m.garmentType, ...m.genders, ...m.placements, ...m.views, ...(m.viewNote ? [m.viewNote] : [])].filter(Boolean).join(" · ")}</span>
                <span className={cn("ml-auto shrink-0 text-xs", m.printAreas.length === 0 ? "text-muted-foreground" : "")}>{m.printAreas.length} kutu</span>
              </label>
            </li>
          ))}
        </ul>
        {withBoxes > 0 && (
          <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" /> Seçilenlerden {withBoxes} tanesinin mevcut kutuları silinip değiştirilecek.
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Vazgeç
          </Button>
          <Button type="button" onClick={() => void apply()} disabled={busy || picked.size === 0} data-testid="apply-boxes-confirm">
            {busy && <Loader2 className="animate-spin" />} Uygula ({picked.size})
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
  onNewColor,
}: {
  mockup: LibraryMockupDTO;
  /** Kütüphanedeki diğer mockup'lar (kutu kopyalama hedefleri) */
  others: LibraryMockupDTO[];
  colors: MockupColorDTO[];
  options: MockupOptionLists;
  onClose: () => void;
  onSaved: (s: LibraryState) => void;
  /** Kutular başka mockup'lara uygulandı (editör açık kalır) */
  onApplied: (s: LibraryState) => void;
  onNewColor: (name: string, shade: Shade) => Promise<string | null>;
}) {
  const [applyOpen, setApplyOpen] = useState(false);
  const [areas, setAreas] = useState<PrintArea[]>(mockup.printAreas);
  const [fields, setFields] = useState<MockupFieldsValue>({
    colorId: mockup.colorId,
    garmentType: mockup.garmentType,
    genders: mockup.genders,
    placements: mockup.placements,
    views: mockup.views,
    viewNote: mockup.viewNote,
  });
  const [saving, setSaving] = useState(false);
  const dirty =
    fields.colorId !== mockup.colorId ||
    fields.garmentType !== mockup.garmentType ||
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
    toast.success("Mockup kaydedildi.");
    onSaved(res.data);
  }

  const profiles = mockup.linkedProfiles;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-6xl" data-testid="mockup-dialog">
        <DialogHeader>
          <DialogTitle>Mockup&apos;ı düzenle</DialogTitle>
          <DialogDescription>
            Baskı kutuları mockup&apos;a aittir ve bağlı tüm profiller tarafından paylaşılır. Bir fotoğrafta birden fazla kutu olabilir; koordinatlar görsele göre oransaldır.
            {profiles.length > 0 ? ` Bağlı profiller: ${profiles.map((p) => p.name).join(", ")}.` : " Henüz hiçbir profile bağlı değil."}
          </DialogDescription>
        </DialogHeader>
        <MockupFields
          idPrefix="edit"
          value={fields}
          onChange={setFields}
          colors={colors}
          options={options}
          keep={{ garmentType: mockup.garmentType, genders: mockup.genders, placements: mockup.placements, views: mockup.views }}
          onNewColor={onNewColor}
          placementExtra={
            <button
              type="button"
              className="text-xs text-primary hover:underline disabled:opacity-50"
              disabled={areas.length === 0}
              onClick={() => setFields((f) => ({ ...f, placements: suggestPlacements(areas.map((a) => a.role), options.placements) }))}
              data-testid="suggest-placements"
            >
              Kutulardan öner
            </button>
          }
        />
        <MockupBoxEditor imageUrl={mediaThumbUrl(mockup.id, 1600)} fallbackAspect={mockup.width && mockup.height ? mockup.width / mockup.height : 0.8} areas={areas} onChange={setAreas} viewLabel={fields.views.join(" ")} />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="sm:mr-auto"
            onClick={() => setApplyOpen(true)}
            disabled={saving || others.length === 0}
            title={others.length === 0 ? "Kütüphanede başka boş mockup yok" : "Bu kutuları kütüphanedeki diğer boş mockup'lara kopyala"}
            data-testid="apply-boxes"
          >
            <CopyCheck /> Kutuları diğer mockup&apos;lara uygula
          </Button>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            {dirty ? "Vazgeç" : "Kapat"}
          </Button>
          <Button type="button" onClick={() => void save()} disabled={saving || !dirty || !fields.colorId} data-testid="save-boxes">
            {saving ? "Kaydediliyor..." : "Kaydet"}
          </Button>
        </DialogFooter>
        {applyOpen && <ApplyBoxesDialog source={mockup} areas={areas} others={others} onClose={() => setApplyOpen(false)} onApplied={onApplied} />}
      </DialogContent>
    </Dialog>
  );
}
