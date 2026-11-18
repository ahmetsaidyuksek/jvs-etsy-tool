"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { MAX_DESIGNS_PER_SKU } from "@/lib/etsy/limits";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ImageOff, Plus, Trash2 } from "lucide-react";
import {
  deleteDesignAction,
  deleteSkuAction,
  reorderDesignsAction,
  setDesignToneAction,
  syncDriveNamesAction,
} from "@/app/(dashboard)/bolumler/actions";
import { DriveImportDesigns } from "@/components/skus/drive-import-designs";
import { SyncButton } from "@/components/sync/sync-button";
import { ToneControl } from "@/components/skus/tone-control";
import { UploadClient } from "@/components/uploads/upload-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import type { InkTone } from "@/lib/profiles/types";
import { FILE_ROLE_LABELS, type SkuCardDTO, type SkuDesignDTO } from "@/lib/sections/types";

function Thumb({ fileId, status, alt, className }: { fileId: string | undefined; status: string | undefined; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className={cn("overflow-hidden rounded-lg bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]", className)}>
      {fileId && status === "uploaded" && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- Drive küçük resmi kimlik doğrulamalı kendi rotamızdan gelir
        <img src={`/api/drive/thumbnail/file/${fileId}?size=300`} alt={alt} loading="lazy" onError={() => setFailed(true)} className="size-full object-contain" />
      ) : (
        <div className="flex size-full items-center justify-center text-muted-foreground">
          <ImageOff className="size-5" />
        </div>
      )}
    </div>
  );
}

function DesignRow({
  design,
  index,
  count,
  canDelete,
  busy,
  onTone,
  onMove,
  onDelete,
}: {
  design: SkuDesignDTO;
  index: number;
  count: number;
  canDelete: boolean;
  busy: boolean;
  onTone: (t: InkTone) => void;
  onMove: (dir: -1 | 1) => void;
  onDelete: () => void;
}) {
  const front = design.files.find((f) => f.role === "front");
  const extras = design.files.filter((f) => f.role !== "front");
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row" data-testid="design-row">
      <div className="flex shrink-0 gap-2 self-start">
        <Thumb fileId={front?.id} status={front?.status} alt={`Tasarım ${design.number} ön`} className="size-24" />
        {extras.length > 0 && (
          <div className="flex flex-col gap-1">
            {extras.map((f) => (
              <Thumb key={f.id} fileId={f.id} status={f.status} alt={`Tasarım ${design.number} ${FILE_ROLE_LABELS[f.role]}`} className="size-11" />
            ))}
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-lg font-semibold tabular-nums">Tasarım {design.number}</span>
          <ToneControl value={design.inkTone} onChange={onTone} disabled={busy} label={`Tasarım ${design.number} mürekkep tonu`} />
          <div className="ml-auto flex items-center gap-1">
            <Button type="button" variant="outline" size="icon-sm" disabled={busy || index === 0} onClick={() => onMove(-1)} aria-label="Yukarı taşı">
              <ArrowUp />
            </Button>
            <Button type="button" variant="outline" size="icon-sm" disabled={busy || index === count - 1} onClick={() => onMove(1)} aria-label="Aşağı taşı">
              <ArrowDown />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive"
              disabled={busy || !canDelete}
              onClick={onDelete}
              aria-label="Tasarımı sil"
              title={canDelete ? "Tasarımı sil" : "Son tasarım veya ilanı olan SKU'dan tasarım silinemez"}
            >
              <Trash2 />
            </Button>
          </div>
        </div>
        {design.originalName && <p className="truncate text-xs text-muted-foreground" title={design.originalName}>Özgün ad: {design.originalName}</p>}
        <ul className="space-y-1">
          {design.files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="outline" className="font-normal">
                {FILE_ROLE_LABELS[f.role]}
              </Badge>
              <span className="font-mono">{f.fileName}</span>
              {f.status === "failed" && <Badge variant="destructive">yüklenemedi</Badge>}
              {f.status === "pending" && <Badge variant="secondary">yükleme bekliyor</Badge>}
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

export function SkuEditor({
  sku,
  sectionId,
  sectionName,
  driveConnected,
}: {
  sku: SkuCardDTO;
  sectionId: string;
  sectionName: string;
  driveConnected: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const canDelete = sku.designs.length > 1 && sku.listedWith.length === 0;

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
    void run(() => reorderDesignsAction(sku.id, ids), "Sıra güncellendi; Drive dosyaları yeniden adlandırıldı.");
  };

  const removeDesign = (d: SkuDesignDTO) => {
    if (!window.confirm(`Tasarım ${d.number} silinsin mi? Drive dosyaları çöpe taşınır; sonraki tasarımlar yeniden numaralanır.`)) return;
    void run(() => deleteDesignAction(d.id), `Tasarım ${d.number} silindi.`);
  };

  async function removeSku() {
    const msg = `${sku.code} (${sku.designCount} tasarım) silinsin mi? Drive klasörü çöpe taşınır; ${sku.code} numarası yeniden kullanılmaz.`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    const res = await deleteSkuAction(sku.id);
    if (res.ok) {
      toast.success(`${sku.code} silindi.`);
      router.push(`/bolumler/${sectionId}`);
    } else {
      toast.error(res.error);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          onClick={() => setAdding((v) => !v)}
          disabled={busy || (!adding && sku.designs.length >= MAX_DESIGNS_PER_SKU)}
          title={sku.designs.length >= MAX_DESIGNS_PER_SKU ? `Bir SKU'da en fazla ${MAX_DESIGNS_PER_SKU} tasarım olabilir (Etsy "Design" listesi sınırı)` : undefined}
        >
          <Plus /> Tasarım ekle
        </Button>
        <span className="text-xs tabular-nums text-muted-foreground">
          {sku.designs.length}/{MAX_DESIGNS_PER_SKU} tasarım
        </span>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          title="Drive'daki dosya adlarını buradaki adlarla eşitler (ör. eski CHR-0001_front.png → CHR-0001 - 1.png)"
          onClick={() => void run(() => syncDriveNamesAction(sku.id), "Drive dosya adları güncellendi.")}
        >
          Drive adlarını güncelle
        </Button>
        <DriveImportDesigns
          skuId={sku.id}
          skuCode={sku.code}
          existing={sku.designs.map((d) => ({ number: d.number, roles: d.files.filter((f) => f.status === "uploaded").map((f) => f.role) }))}
          disabled={busy || !driveConnected || sku.designs.length >= MAX_DESIGNS_PER_SKU}
        />
        <SyncButton kind="designs" scope={`sku:${sku.id}`} label="Drive dosyalarını kontrol et" disabledReason={driveConnected ? null : "Drive bağlı değil."} />
        {sku.listedWith.length === 0 && (
          <Button type="button" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={busy} onClick={removeSku}>
            <Trash2 /> SKU&apos;yu sil
          </Button>
        )}
        {sku.listedWith.map((l) => (
          <Badge key={l.profileName} variant="outline" className="font-normal" title="Bu profille ilan var">
            {l.count > 1 ? `${l.profileName} ×${l.count}` : l.profileName}
          </Badge>
        ))}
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
            canDelete={canDelete}
            busy={busy}
            onTone={(t) => changeTone(d, t)}
            onMove={(dir) => move(i, dir)}
            onDelete={() => removeDesign(d)}
          />
        ))}
      </ul>
      {sku.designs.length === 0 && <p className="text-sm text-muted-foreground">Bu SKU&apos;da henüz tasarım yok.</p>}
    </div>
  );
}
