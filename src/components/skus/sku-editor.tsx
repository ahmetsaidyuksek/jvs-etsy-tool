"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useRouter } from "@/lib/ux/router";
import { useState } from "react";
import { MAX_DESIGNS_PER_SKU } from "@/lib/etsy/limits";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ImageOff, Paperclip, Plus, RefreshCw, Trash2, X } from "lucide-react";
import {
  removeDesignFileAction,
  reorderDesignsAction,
  setDesignToneAction,
  setDesignPersonAction,
  syncDriveNamesAction,
  updateSkuNotesAction,
} from "@/app/(dashboard)/sections/actions";
import { DriveImportDesigns } from "@/components/skus/drive-import-designs";
import { MoveSkuDialog, type MoveSection } from "@/components/skus/move-sku-dialog";
import { DeleteDialog, type DeleteTarget } from "@/components/trash/delete-dialog";
import { ToneControl } from "@/components/skus/tone-control";
import { TeePreview } from "@/components/uploads/tee-preview";
import { UploadClient } from "@/components/uploads/upload-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import type { InkTone } from "@/lib/profiles/types";
import { EXTRA_ROLES } from "@/lib/design-roles";
import { useT } from "@/lib/i18n/client";
import { PERSONS } from "@/lib/mockups/persons";
import type { TranslationKey } from "@/lib/i18n/types";
import { type FileRole, type SkuCardDTO, type SkuDesignDTO } from "@/lib/sections/types";
import { uploadDesignFile } from "@/lib/uploads/replace-client";

const NOTES_MAX = 2000;

function useRoleLabel(): (role: FileRole) => string {
  const t = useT();
  return (role) => t(`upload.roles.${role}` as TranslationKey);
}
const ACCEPT = ".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp";

function thumbUrl(fileId: string, rev: number, size = 300): string {
  return `/api/drive/thumbnail/file/${fileId}?size=${size}${rev ? `&v=${rev}` : ""}`;
}

function Thumb({
  fileId,
  status,
  alt,
  className,
  rev,
}: {
  fileId: string | undefined;
  status: string | undefined;
  alt: string;
  className?: string;
  rev: number;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("overflow-hidden rounded-lg bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]", className)}>
      {fileId && status === "uploaded" && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Drive küçük resmi kimlik doğrulamalı kendi rotamızdan gelir
        <img src={thumbUrl(fileId, rev)} alt={alt} loading="lazy" onError={() => setFailed(true)} className="size-full object-contain" />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff className="size-5" />
        </div>
      )}
    </div>
  );
}

/** Dosya seçici etiketi (gizli input); busy iken devre dışı. */
function FilePick({
  label,
  ariaLabel,
  disabled,
  title,
  icon,
  onFile,
}: {
  label: string;
  ariaLabel: string;
  disabled: boolean;
  title?: string;
  icon: React.ReactNode;
  onFile: (file: File) => void;
}) {
  return (
    <label
      className={cn(
        "inline-flex h-6 items-center gap-1 rounded-md border border-input px-2 text-xs hover:bg-muted",
        disabled ? "pointer-events-none opacity-50" : "cursor-pointer",
      )}
      title={title}
    >
      {icon} {label}
      <input
        type="file"
        hidden
        accept={ACCEPT}
        aria-label={ariaLabel}
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onFile(file);
        }}
      />
    </label>
  );
}

function DesignRow({
  design,
  index,
  count,
  lastDesign,
  busy,
  rev,
  driveConnected,
  onTone,
  onPerson,
  onMove,
  onDelete,
  onFile,
  onRemoveFile,
}: {
  design: SkuDesignDTO;
  index: number;
  count: number;
  lastDesign: boolean;
  busy: boolean;
  rev: number;
  driveConnected: boolean;
  onTone: (t: InkTone) => void;
  onPerson: (p: string) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
  onFile: (role: FileRole, mode: "replace" | "add", file: File) => void;
  onRemoveFile: (fileId: string, role: FileRole) => void;
}) {
  const t = useT();
  const roleLabel = useRoleLabel();
  const front = design.files.find((f) => f.role === "front");
  const extras = design.files.filter((f) => f.role !== "front");
  const fileOpsOff = busy || !driveConnected;
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row" data-testid="design-row">
      <div className="flex shrink-0 gap-2 self-start">
        <Thumb fileId={front?.id} status={front?.status} alt={t("skus.editor.designAlt", { n: design.number })} className="size-24" rev={rev} />
        {extras.length > 0 && (
          <div className="flex flex-col gap-1">
            {extras.map((f) => (
              <Thumb key={f.id} fileId={f.id} status={f.status} alt={t("skus.editor.designRoleAlt", { n: design.number, role: roleLabel(f.role) })} className="size-11" rev={rev} />
            ))}
          </div>
        )}
      </div>
      {front?.status === "uploaded" && <TeePreview src={thumbUrl(front.id, rev)} tone={design.inkTone} className="self-start" />}
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-semibold tabular-nums">{t("skus.editor.design", { n: design.number })}</span>
          <ToneControl value={design.inkTone} onChange={onTone} disabled={busy} label={t("skus.editor.toneLabel", { n: design.number })} />
          <select
            className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
            value={design.person}
            disabled={busy}
            title={t("ctlg.person.designHint")}
            aria-label={t("ctlg.person.designLabel")}
            onChange={(e) => onPerson(e.target.value)}
            data-testid="design-person"
          >
            <option value="">{t("ctlg.person.designLabel")}: {t("ctlg.person.none")}</option>
            {PERSONS.map((p) => (
              <option key={p} value={p}>
                {t(`ctlg.person.${p}`)}
              </option>
            ))}
          </select>
          <div className="ml-auto flex items-center gap-1">
            <Button type="button" variant="outline" size="icon-sm" disabled={busy || index === 0} onClick={() => onMove(-1)} aria-label={t("skus.editor.moveUp")}>
              <ArrowUp />
            </Button>
            <Button type="button" variant="outline" size="icon-sm" disabled={busy || index === count - 1} onClick={() => onMove(1)} aria-label={t("skus.editor.moveDown")}>
              <ArrowDown />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={busy}
              onClick={onDelete}
              aria-label={t("skus.editor.deleteDesign")}
              title={lastDesign ? t("skus.editor.deleteLastTitle") : t("skus.editor.deleteDesign")}
            >
              <Trash2 />
            </Button>
          </div>
        </div>
        {design.originalName && <p className="truncate text-xs text-muted-foreground" title={design.originalName}>{t("skus.editor.originalName", { name: design.originalName })}</p>}
        <ul className="space-y-1">
          {design.files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="outline" className="font-normal">
                {roleLabel(f.role)}
              </Badge>
              <span className="font-mono">{f.fileName}</span>
              {f.status === "failed" && <Badge variant="destructive">{t("skus.editor.failed")}</Badge>}
              {f.status === "pending" && <Badge variant="secondary">{t("skus.editor.pending")}</Badge>}
              <FilePick
                label={t("skus.editor.replace")}
                ariaLabel={t("skus.editor.replaceAria", { n: design.number, role: roleLabel(f.role) })}
                disabled={fileOpsOff}
                title={t("skus.editor.replaceTitle")}
                icon={<RefreshCw className="size-3" />}
                onFile={(file) => onFile(f.role, "replace", file)}
              />
              {f.role !== "front" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground hover:text-destructive"
                  disabled={busy}
                  onClick={() => onRemoveFile(f.id, f.role)}
                  aria-label={t("skus.editor.removeFileAria", { role: roleLabel(f.role) })}
                  title={t("skus.editor.removeFileTitle")}
                >
                  <X />
                </Button>
              )}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          {EXTRA_ROLES
            .filter((r) => !design.files.some((f) => f.role === r))
            .map((r) => (
              <FilePick
                key={r}
                label={t("skus.editor.addFile", { role: roleLabel(r) })}
                ariaLabel={t("skus.editor.addFileAria", { n: design.number, role: roleLabel(r) })}
                disabled={fileOpsOff}
                icon={<Paperclip className="size-3" />}
                onFile={(file) => onFile(r, "add", file)}
              />
            ))}
        </div>
      </div>
    </li>
  );
}

export function SkuEditor({
  sku,
  sectionId,
  sectionName,
  driveConnected,
  notes,
  moveTargets,
}: {
  sku: SkuCardDTO;
  sectionId: string;
  sectionName: string;
  driveConnected: boolean;
  notes: string | null;
  /** SKU'nun taşınabileceği diğer (aktif) bölümler */
  moveTargets: MoveSection[];
}) {
  const router = useRouter();
  const t = useT();
  const roleLabel = useRoleLabel();
  const [busy, setBusy] = useBusyState(false);
  const [adding, setAdding] = useState(false);
  const [rev, setRev] = useState(0);
  const [noteText, setNoteText] = useState(notes ?? "");
  const [savedNote, setSavedNote] = useState(notes ?? "");
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  async function run(fn: () => Promise<{ ok: true; warning?: string | null } | { ok: false; error: string }>, success?: string) {
    setBusy(true);
    try {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      if (res.warning) toast.warning(res.warning, { duration: 12000 });
      else if (success) toast.success(success);
      router.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  }

  const changeTone = (d: SkuDesignDTO, t: InkTone) => {
    if (t !== d.inkTone) void run(() => setDesignToneAction(d.id, t));
  };

  const move = (i: number, dir: -1 | 1) => {
    const ids = sku.designs.map((d) => d.id);
    [ids[i], ids[i + dir]] = [ids[i + dir], ids[i]];
    void run(() => reorderDesignsAction(sku.id, ids), t("skus.editor.orderUpdated"));
  };

  const removeDesign = (d: SkuDesignDTO) => {
    setDeleteTarget({
      kind: "design",
      ids: [d.id],
      title: sku.designs.length <= 1 ? t("skus.editor.deleteLastSku", { code: sku.code }) : t("skus.editor.deleteDesignTitle", { n: d.number }),
    });
  };

  async function fileOp(d: SkuDesignDTO, role: FileRole, mode: "replace" | "add", file: File) {
    setBusy(true);
    const toastId = toast.loading(t("skus.editor.fileProcessing"));
    try {
      const res = await uploadDesignFile({
        file,
        designId: d.id,
        role,
        mode,
        confirm: (m) => window.confirm(m),
        onStep: (text) => toast.loading(text, { id: toastId }),
      });
      toast.dismiss(toastId);
      if (res.ok) {
        const label = t("skus.editor.fileLabel", { n: d.number, role: roleLabel(role) });
        if (res.warning) toast.warning(res.warning, { duration: 12000 });
        else toast.success(mode === "replace" ? t("skus.editor.fileReplaced", { label }) : t("skus.editor.fileAdded", { label }));
        setRev((v) => v + 1);
        router.refresh();
      } else if (!res.cancelled) {
        toast.error(res.error, { duration: 10000 });
      }
    } finally {
      toast.dismiss(toastId);
      setBusy(false);
    }
  }

  function removeFile(d: SkuDesignDTO, fileId: string, role: FileRole) {
    if (!window.confirm(t("skus.editor.confirmRemoveFile", { n: d.number, role: roleLabel(role) }))) return;
    void run(() => removeDesignFileAction(fileId), t("skus.editor.fileRemoved"));
  }

  async function saveNotes() {
    const ok = await run(() => updateSkuNotesAction(sku.id, noteText), t("skus.editor.noteSaved"));
    if (ok) setSavedNote(noteText.trim());
  }

  function removeSku() {
    setDeleteTarget({ kind: "sku", ids: [sku.id], title: t("skus.editor.deleteSkuTitle", { code: sku.code }) });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          onClick={() => setAdding((v) => !v)}
          busy={busy} disabled={busy || (!adding && sku.designs.length >= MAX_DESIGNS_PER_SKU)}
          title={sku.designs.length >= MAX_DESIGNS_PER_SKU ? t("skus.editor.maxDesignsTitle", { max: MAX_DESIGNS_PER_SKU }) : undefined}
        >
          <Plus /> {t("skus.editor.addDesign")}
        </Button>
        <span className="text-xs tabular-nums text-muted-foreground">
          {t("skus.editor.designsCount", { count: sku.designs.length, max: MAX_DESIGNS_PER_SKU })}
        </span>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          title={t("skus.editor.syncNamesTitle")}
          onClick={() => void run(() => syncDriveNamesAction(sku.id), t("skus.editor.namesSynced"))}
        >
          {t("skus.editor.syncNames")}
        </Button>
        <DriveImportDesigns
          skuId={sku.id}
          skuCode={sku.code}
          existing={sku.designs.map((d) => ({ number: d.number, roles: d.files.filter((f) => f.status === "uploaded").map((f) => f.role) }))}
          disabled={busy || !driveConnected || sku.designs.length >= MAX_DESIGNS_PER_SKU}
        />
        <MoveSkuDialog
          skuId={sku.id}
          skuCode={sku.code}
          sections={moveTargets}
          disabled={busy || !driveConnected || moveTargets.length === 0}
          onBusy={setBusy}
        />
        <Button type="button" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={busy} onClick={removeSku}>
          <Trash2 /> {t("skus.editor.deleteSku")}
        </Button>
        {sku.listedWith.map((l) => (
          <Badge key={l.profileName} variant="outline" className="font-normal" title={t("skus.card.listedWith")}>
            {l.count > 1 ? `${l.profileName} ×${l.count}` : l.profileName}
          </Badge>
        ))}
      </div>

      <div className="space-y-2 rounded-xl border bg-card p-3">
        <label htmlFor="sku-notes" className="text-sm font-medium">
          {t("skus.editor.noteLabel")}
        </label>
        <Textarea
          id="sku-notes"
          value={noteText}
          maxLength={NOTES_MAX}
          rows={2}
          disabled={busy}
          placeholder={t("skus.editor.notePlaceholder")}
          onChange={(e) => setNoteText(e.target.value)}
        />
        <div className="flex items-center gap-3">
          <Button type="button" size="sm" busy={busy} disabled={busy || noteText.trim() === savedNote.trim()} onClick={saveNotes}>
            {t("skus.editor.saveNote")}
          </Button>
          <span className="text-xs tabular-nums text-muted-foreground">
            {noteText.length}/{NOTES_MAX}
          </span>
        </div>
      </div>

      {adding && (
        <div className="rounded-xl border bg-muted/30 p-3">
          <UploadClient
            mode="add"
            addTo={{ id: sku.id, code: sku.code, nextNumber: sku.designs.length + 1, sectionId, sectionName }}
            sections={[]}
            driveConnected={driveConnected}
            onDone={() => router.refresh()}
          />
        </div>
      )}

      <ul className="space-y-3">
        {sku.designs.map((d, i) => (
          <DesignRow
            key={d.id}
            design={d}
            index={i}
            count={sku.designs.length}
            lastDesign={sku.designs.length <= 1}
            busy={busy}
            rev={rev}
            driveConnected={driveConnected}
            onTone={(t) => changeTone(d, t)}
            onPerson={(p) => p !== d.person && void run(() => setDesignPersonAction(d.id, p))}
            onMove={(dir) => move(i, dir)}
            onDelete={() => removeDesign(d)}
            onFile={(role, mode, file) => void fileOp(d, role, mode, file)}
            onRemoveFile={(fileId, role) => removeFile(d, fileId, role)}
          />
        ))}
      </ul>
      {sku.designs.length === 0 && <p className="text-sm text-muted-foreground">{t("skus.editor.noDesigns")}</p>}
      <DeleteDialog
        target={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onDeleted={(d) => {
          if (deleteTarget?.kind === "sku" || d.becameSku) router.push(`/sections/${sectionId}`);
        }}
      />
    </div>
  );
}
