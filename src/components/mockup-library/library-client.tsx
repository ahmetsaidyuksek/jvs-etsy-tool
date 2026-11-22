"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, Pencil, RefreshCw, Trash2, Upload } from "lucide-react";
import {
  completeLibraryUploadAction,
  createColorAction,
  failLibraryUploadAction,
  prepareLibraryUploadAction,
  refreshLibraryAction,
  retryLibraryUploadAction,
} from "@/app/(dashboard)/bos-mockuplar/actions";
import { DeleteDialog, type DeleteTarget } from "@/components/trash/delete-dialog";
import { SectionTabs } from "@/components/section-tabs";
import { SyncButton } from "@/components/sync/sync-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { SingleSelect } from "@/components/profiles/multi-select";
import { PRINT_ROLE_LABELS } from "@/lib/mockups/geometry";
import { checkFile, guessMime, mediaThumbUrl, readImageSize } from "@/lib/profile-media/client";
import type { MockupOptionLists } from "@/lib/profile-media/options";
import { putFile } from "@/lib/uploads/browser";
import { EMPTY_FILTERS, filterMockups, type LibraryFilters, type LibraryMockupDTO, type LibraryState, type Shade } from "@/lib/mockup-library/types";
import { cn } from "@/lib/utils";
import { ColorsPanel, ShadeDot } from "./colors-panel";
import { DriveImportLibrary } from "./drive-import-library";
import { MockupEditDialog } from "./mockup-edit-dialog";
import { EMPTY_FIELDS, MockupFields, type MockupFieldsValue } from "./mockup-fields";

type Upload = { key: string; name: string; pct: number; phase: "hazırlanıyor" | "yükleniyor" | "doğrulanıyor" | "hata"; error?: string; canRetry?: boolean };
let seq = 0;

function StatusBadge({ status, driveMissing }: { status: string; driveMissing?: boolean }) {
  if (status === "uploaded") return null;
  return (
    <span className="rounded bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
      {driveMissing ? "Drive'da bulunamadı" : status === "pending" ? "Yükleme tamamlanmadı" : "Yükleme başarısız"}
    </span>
  );
}

function Badges({ m }: { m: LibraryMockupDTO }) {
  const items: { t: string; kind: string }[] = [
    ...(m.garmentType ? [{ t: m.garmentType, kind: "tür" }] : []),
    ...m.genders.map((t) => ({ t, kind: "cinsiyet" })),
    ...m.placements.map((t) => ({ t, kind: "yer" })),
    ...m.views.map((t) => ({ t, kind: "görünüm" })),
    ...(m.viewNote ? [{ t: m.viewNote, kind: "açıklama" }] : []),
  ];
  if (items.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {items.map((b, i) => (
        <span key={`${b.kind}-${b.t}-${i}`} title={b.kind} className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">
          {b.t}
        </span>
      ))}
    </span>
  );
}

function Thumb({ m }: { m: Pick<LibraryMockupDTO, "id" | "status" | "fileName"> }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="flex aspect-square items-center justify-center overflow-hidden rounded-md bg-muted">
      {m.status === "uploaded" && !broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaThumbUrl(m.id, 400)} alt={m.fileName} loading="lazy" className="size-full object-contain" onError={() => setBroken(true)} />
      ) : (
        <ImagePlus className="size-6 text-muted-foreground" />
      )}
    </div>
  );
}

function MockupCard({ m, selected, onSelect, onEdit, onDelete }: { m: LibraryMockupDTO; selected: boolean; onSelect: (on: boolean) => void; onEdit: () => void; onDelete: () => void }) {
  const roles = m.printAreas.map((a) => PRINT_ROLE_LABELS[a.role]).join(" + ");
  const n = m.linkedProfiles.length;
  return (
    <li className="space-y-1.5 rounded-lg border p-2" data-testid="mockup-card" data-color={m.colorName}>
      <Checkbox checked={selected} onCheckedChange={(v) => onSelect(v === true)} aria-label={`${m.fileName} seç`} />
      <button type="button" className="relative block w-full" onClick={onEdit} aria-label={`${m.colorName} mockup'ını düzenle`}>
        <Thumb m={m} />
        {m.printAreas.map((a) => (
          <span key={a.id} className="pointer-events-none absolute border border-primary bg-primary/10" style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%` }} />
        ))}
      </button>
      <div className="flex items-center justify-between gap-1">
        <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium" title={m.fileName}>
          <ShadeDot shade={m.shade} />
          <span className="truncate">{m.colorName}</span>
        </span>
        <StatusBadge status={m.status} driveMissing={m.driveMissing} />
      </div>
      <Badges m={m} />
      <p className={cn("text-[11px]", m.printAreas.length === 0 ? "text-destructive" : "text-muted-foreground")}>{m.printAreas.length === 0 ? "Baskı kutusu yok" : roles}</p>
      {n === 0 ? (
        <p className="text-[11px] text-muted-foreground" data-testid="linked-count">
          Hiçbir profile bağlı değil
        </p>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger render={<button type="button" className="text-left text-[11px] text-primary underline-offset-2 hover:underline" data-testid="linked-count" />}>
            {n} profile bağlı
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-48" data-testid="linked-profiles">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Bağlı profiller (eşleştirme sekmesi)</DropdownMenuLabel>
              {m.linkedProfiles.map((p) => (
                <DropdownMenuItem key={p.id} render={<Link href={`/profiles/${p.id}#bos-mockup`} />}>
                  {p.name}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <div className="flex items-center gap-1">
        <Button type="button" size="icon-xs" variant="outline" aria-label="Düzenle" disabled={m.status !== "uploaded"} onClick={onEdit}>
          <Pencil />
        </Button>
        <Button type="button" size="icon-xs" variant="outline" className="ml-auto text-destructive" aria-label="Sil" onClick={onDelete} data-testid="delete-mockup">
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}

/**
 * "Boş Mockuplar" sayfası: global kütüphane. Renk listesi, yükleme satırı (Renk · Tişört türü · Cinsiyet · Tasarım yeri · Görünüm · Açıklama),
 * mockup ızgarası + süzgeçler, düzenleme (baskı kutuları dahil) ve Drive'dan ekleme. Dosyalar tarayıcıdan doğrudan Drive'a yüklenir.
 */
export function LibraryClient({ initial, options, driveConnected }: { initial: LibraryState; options: MockupOptionLists; driveConnected: boolean }) {
  const [state, setState] = useState<LibraryState>(initial);
  const [fields, setFields] = useState<MockupFieldsValue>(EMPTY_FIELDS);
  const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const input = useRef<HTMLInputElement>(null);
  const retryFiles = useRef(new Map<string, { file: File; id: string }>());

  const { colors, mockups } = state;
  const effectiveColor = colors.some((c) => c.id === fields.colorId) ? fields.colorId : (colors[0]?.id ?? "");
  const visible = filterMockups(mockups, filters);
  const editingMockup = mockups.find((m) => m.id === editing) ?? null;
  const pendingUploads = uploads.filter((u) => u.phase !== "hata").length;

  function patchUpload(key: string, p: Partial<Upload>) {
    setUploads((u) => u.map((x) => (x.key === key ? { ...x, ...p } : x)));
  }

  /** Yeni renk (yukleme satiri / duzenleme / Drive ice aktarma ortak): basariysa yeni rengin kimligi. */
  async function addColor(name: string, shade: Shade): Promise<string | null> {
    const res = await createColorAction(name, shade);
    if (!res.ok) {
      toast.error(res.error);
      return null;
    }
    setState(res.data);
    toast.success(`"${name}" rengi eklendi.`);
    return res.data.colors.find((c) => c.name.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))?.id ?? null;
  }

  async function uploadOne(file: File, f: MockupFieldsValue, key: string): Promise<string | null> {
    const fail = (msg: string) => {
      patchUpload(key, { phase: "hata", error: msg, canRetry: false });
      return msg;
    };
    const problem = checkFile(file, "image");
    if (problem) return fail(problem);
    let meta: { width: number; height: number };
    try {
      meta = await readImageSize(file);
    } catch (err) {
      return fail(err instanceof Error ? err.message : "Dosya okunamadı.");
    }
    const mime = guessMime(file);
    const prep = await prepareLibraryUploadAction({
      origin: window.location.origin,
      name: file.name,
      mimeType: mime,
      size: file.size,
      width: meta.width > 0 ? meta.width : undefined,
      height: meta.height > 0 ? meta.height : undefined,
      colorId: f.colorId,
      garmentType: f.garmentType,
      genders: f.genders,
      placements: f.placements,
      views: f.views,
      viewNote: f.viewNote.trim(),
    });
    if (!prep.ok) return fail(prep.error);
    return finishUpload(prep.data.id, prep.data.uploadUrl, file, mime, key);
  }

  async function finishUpload(id: string, uploadUrl: string, file: File, mime: string, key: string): Promise<string | null> {
    retryFiles.current.set(key, { file, id });
    patchUpload(key, { phase: "yükleniyor", pct: 0, error: undefined, canRetry: false });
    try {
      const { id: driveFileId } = await putFile(uploadUrl, file, mime, (loaded, total) => patchUpload(key, { pct: Math.round((loaded / total) * 100) }));
      patchUpload(key, { phase: "doğrulanıyor", pct: 100 });
      const res = await completeLibraryUploadAction({ id, driveFileId });
      if (!res.ok) {
        patchUpload(key, { phase: "hata", error: res.error, canRetry: true });
        return res.error;
      }
      setState(res.data);
      retryFiles.current.delete(key);
      setUploads((u) => u.filter((x) => x.key !== key));
      return null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Yükleme başarısız.";
      await failLibraryUploadAction(id).catch(() => undefined);
      patchUpload(key, { phase: "hata", error: msg, canRetry: true });
      return msg;
    }
  }

  async function retry(key: string) {
    const r = retryFiles.current.get(key);
    if (!r) return;
    patchUpload(key, { phase: "hazırlanıyor", error: undefined });
    const res = await retryLibraryUploadAction(r.id);
    if (!res.ok) {
      patchUpload(key, { phase: "hata", error: res.error });
      return;
    }
    await finishUpload(r.id, res.data.uploadUrl, r.file, guessMime(r.file), key);
  }

  async function uploadMany(files: File[]) {
    if (files.length === 0) return;
    setBusy(true);
    let failed = 0;
    // Sirayla: dosya adi cakisma ekleri ve sira numaralari karismasin.
    for (const file of files) {
      const key = `u${++seq}`;
      setUploads((u) => [...u, { key, name: file.name, pct: 0, phase: "hazırlanıyor" }]);
      const err = await uploadOne(file, { ...fields, colorId: effectiveColor }, key);
      if (err) {
        failed++;
        toast.error(err);
      }
    }
    setBusy(false);
    if (failed === 0) toast.success(files.length > 1 ? `${files.length} dosya yüklendi.` : "Dosya yüklendi.");
  }

  async function afterDeleted() {
    setSelected(new Set());
    const res = await refreshLibraryAction();
    if (res.ok) setState(res.data);
  }

  function toggle(id: string, on: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const colorFilterOptions = colors.map((c) => ({ value: c.id, label: c.name }));
  const used = (pick: (m: LibraryMockupDTO) => string[]) => [...new Set(mockups.flatMap(pick))].map((v) => ({ value: v, label: v }));

  const mockupsTab = (
    <div className="space-y-5">
      {!driveConnected && (
        <p role="alert" className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Google Drive bağlı değil; yükleme yapılamaz. Ayarlar sayfasından Drive&apos;a bağlanın.
        </p>
      )}

      {colors.length === 0 ? (
        <p className="rounded-lg border bg-muted/30 p-3 text-sm text-muted-foreground" data-testid="no-colors">
          Mockup yüklemek için önce bir renk ekleyin: <span className="font-medium">Renkler</span> sekmesinden ya da aşağıdaki &quot;Yeni renk ekle&quot; bağlantısından.
        </p>
      ) : null}

      <div className="space-y-3 rounded-lg border bg-muted/30 p-3" data-testid="upload-row">
        <MockupFields idPrefix="up" value={{ ...fields, colorId: effectiveColor }} onChange={setFields} colors={colors} options={options} onNewColor={addColor} disabled={busy} />
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            hidden
            data-testid="mockup-input"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void uploadMany(files);
            }}
          />
          <Button type="button" size="sm" disabled={busy || !driveConnected || !effectiveColor} onClick={() => input.current?.click()}>
            <Upload /> Mockup yükle
          </Button>
          <DriveImportLibrary colors={colors} options={options} defaults={{ ...fields, colorId: effectiveColor }} disabled={busy || !driveConnected} onState={setState} onNewColor={addColor} />
        </div>
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-1.5 rounded-lg border p-3" data-testid="upload-list" aria-live="polite">
          {uploads.map((u) => (
            <li key={u.key} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="max-w-60 truncate font-medium">{u.name}</span>
              {u.phase === "hata" ? (
                <>
                  <span className="text-destructive">{u.error}</span>
                  {u.canRetry && (
                    <Button type="button" size="xs" variant="outline" onClick={() => void retry(u.key)}>
                      <RefreshCw /> Tekrar dene
                    </Button>
                  )}
                  <Button type="button" size="xs" variant="ghost" onClick={() => setUploads((x) => x.filter((y) => y.key !== u.key))}>
                    Kapat
                  </Button>
                </>
              ) : (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  <span className="text-muted-foreground">
                    {u.phase}
                    {u.phase === "yükleniyor" ? ` %${u.pct}` : ""}
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {pendingUploads > 0 && <p className="text-xs text-muted-foreground">Yükleme sürerken sayfayı kapatmayın.</p>}

      <div className="flex flex-wrap items-end gap-3" data-testid="filters">
        <div className="space-y-1.5">
          <Label htmlFor="f-color">Renk süz</Label>
          <SingleSelect id="f-color" className="w-44" value={filters.color} onChange={(v) => setFilters((f) => ({ ...f, color: v }))} options={colorFilterOptions} clearLabel="Hepsi" placeholder="Hepsi" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-garment">Tişört türü süz</Label>
          <SingleSelect id="f-garment" className="w-44" value={filters.garmentType} onChange={(v) => setFilters((f) => ({ ...f, garmentType: v }))} options={used((m) => (m.garmentType ? [m.garmentType] : []))} clearLabel="Hepsi" placeholder="Hepsi" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-gender">Cinsiyet süz</Label>
          <SingleSelect id="f-gender" className="w-44" value={filters.gender} onChange={(v) => setFilters((f) => ({ ...f, gender: v }))} options={used((m) => m.genders)} clearLabel="Hepsi" placeholder="Hepsi" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-placement">Tasarım yeri süz</Label>
          <SingleSelect id="f-placement" className="w-44" value={filters.placement} onChange={(v) => setFilters((f) => ({ ...f, placement: v }))} options={used((m) => m.placements)} clearLabel="Hepsi" placeholder="Hepsi" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-view">Görünüm süz</Label>
          <SingleSelect id="f-view" className="w-44" value={filters.view} onChange={(v) => setFilters((f) => ({ ...f, view: v }))} options={used((m) => m.views)} clearLabel="Hepsi" placeholder="Hepsi" />
        </div>
        {JSON.stringify(filters) !== JSON.stringify(EMPTY_FILTERS) && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setFilters(EMPTY_FILTERS)}>
            Süzgeçleri temizle
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground" data-testid="count">
          {visible.length} / {mockups.length} mockup
        </span>
      </div>

      {selected.size > 0 && (
        <div className="flex items-center gap-2 text-sm">
          <span className="tabular-nums">{selected.size} seçili</span>
          <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => setDeleteTarget({ kind: "blankMockup", ids: [...selected], title: `${selected.size} boş mockup silinsin mi?` })}>
            <Trash2 /> Seçilenleri sil
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Seçimi temizle
          </Button>
        </div>
      )}

      {mockups.length === 0 ? (
        <p className="text-sm text-muted-foreground">Kütüphane boş. Yukarıdan mockup yükleyin ya da Drive&apos;dan ekleyin.</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">Süzgeçlere uyan mockup yok.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6" data-testid="mockup-grid">
          {visible.map((m) => (
            <MockupCard key={m.id} m={m} selected={selected.has(m.id)} onSelect={(on) => toggle(m.id, on)} onEdit={() => setEditing(m.id)} onDelete={() => setDeleteTarget({ kind: "blankMockup", ids: [m.id], title: `"${m.fileName}" silinsin mi?` })} />
          ))}
        </ul>
      )}
    </div>
  );

  const noMockupColors = colors.filter((c) => c.mockupCount === 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-2" data-testid="library-sync">
        <SyncButton
          kind="profile-blank-mockups"
          label="Drive'ı kontrol et: dosya adlarını yeni kurala göre düzenle / Boş Mockuplar klasörüne taşı"
          size="sm"
          disabledReason={driveConnected ? null : "Drive bağlı değil."}
        />
        <p className="max-w-3xl text-xs text-muted-foreground">
          Mockup dosyaları Drive&apos;da <span className="font-medium">Etsy Tasarımları / Boş Mockuplar</span> klasöründe tutulur. Eski profil klasörlerindeki dosyalar bu düğmeyle (önizlemeyi onaylayarak) oraya taşınır ve yeni ad kuralına göre adlandırılır:{" "}
          <span className="font-mono">Renk - Tişört türü - Cinsiyet - Tasarım yeri - Görünüm - Açıklama</span>. Profillerde kullanmak için profilin <Link href="/profiles" className="text-primary hover:underline">Görseller</Link> sekmesine bakın.{" "}
          <span data-testid="garment-rule-hint">
            Tişört türü kuralı: türü dolu mockup, bir profilde yalnızca profilin beden değerlerinden biri o türle başlıyorsa (örn. &quot;Long Sleeve / M&quot;) kullanılır; türü boş mockup her yerde kullanılır. Ana görsel (yıldız) profilin Görseller sekmesinde işaretlenir.
          </span>
        </p>
      </div>
      <SectionTabs
        ariaLabel="Boş mockup bölümleri"
        tabs={[
          { id: "mockuplar", label: "Mockuplar", badge: mockups.length, content: mockupsTab },
          {
            id: "renkler",
            label: "Renkler",
            badge: colors.length,
            badgeTone: noMockupColors.length > 0 ? "warn" : "default",
            content: <ColorsPanel colors={colors} onState={setState} onNewColor={addColor} />,
          },
        ]}
      />
      {editingMockup && (
        <MockupEditDialog
          key={editingMockup.id}
          mockup={editingMockup}
          others={mockups.filter((m) => m.id !== editingMockup.id)}
          colors={colors}
          options={options}
          onNewColor={addColor}
          onApplied={setState}
          onClose={() => setEditing(null)}
          onSaved={(s) => {
            setState(s);
            setEditing(null);
          }}
        />
      )}
      <DeleteDialog target={deleteTarget} onClose={() => setDeleteTarget(null)} onDeleted={() => void afterDeleted()} />
    </div>
  );
}
