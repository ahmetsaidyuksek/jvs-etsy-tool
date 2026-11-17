"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImageOff, Trash2 } from "lucide-react";
import { deleteSkuAction, renameSkuAction, setSkuInkToneAction } from "@/app/(dashboard)/bolumler/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "cn";
import type { InkTone } from "@/lib/profiles/types";
import { FILE_ROLE_LABELS, type SkuCardDTO } from "@/lib/sections/types";

export const INK_TONE_OPTIONS: { value: InkTone; label: string }[] = [
  { value: "light", label: "Açık mürekkep" },
  { value: "dark", label: "Koyu mürekkep" },
  { value: "any", label: "Her ikisi" },
];

type Props = {
  sku: SkuCardDTO;
  /** Mockup sayfasında seçim kutusu göstermek için */
  selectable?: boolean;
  selected?: boolean;
  onSelectChange?: (selected: boolean) => void;
  /** Ad ve mürekkep tonu düzenlenebilir mi (varsayılan: evet) */
  editable?: boolean;
};

export function SkuCard({ sku, selectable = false, selected = false, onSelectChange, editable = true }: Props) {
  const [tone, setTone] = useState<InkTone>(sku.inkTone);
  const [name, setName] = useState(sku.displayName);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(sku.displayName);
  const hasFile = sku.files.some((f) => f.status === "uploaded");
  const [imgFailed, setImgFailed] = useState(false);
  const cancelled = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [removed, setRemoved] = useState(false);
  const canDelete = editable && !selectable && sku.listedWith.length === 0;

  // Sunucudan gelen değerler değişirse (ör. yeniden senkronizasyon) yerel durumu eşitle.
  const [prev, setPrev] = useState({ tone: sku.inkTone, name: sku.displayName });
  if (prev.tone !== sku.inkTone || prev.name !== sku.displayName) {
    setPrev({ tone: sku.inkTone, name: sku.displayName });
    setTone(sku.inkTone);
    setName(sku.displayName);
  }

  async function changeTone(next: InkTone) {
    if (next === tone) return;
    const before = tone;
    setTone(next);
    const res = await setSkuInkToneAction(sku.id, next);
    if (!res.ok) {
      setTone(before);
      toast.error(res.error);
    }
  }

  async function commitName() {
    setEditing(false);
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    const next = draft.trim();
    if (!next || next === name) {
      setDraft(name);
      return;
    }
    const before = name;
    setName(next);
    const res = await renameSkuAction(sku.id, next);
    if (!res.ok) {
      setName(before);
      setDraft(before);
      toast.error(res.error);
    }
  }

  async function remove() {
    const msg = hasFile
      ? `"${name}" (${sku.code}) silinsin mi? Drive klasörü çöpe taşınır; ${sku.code} numarası yeniden kullanılmaz.`
      : `"${name}" (${sku.code}) taslağı silinsin mi? Drive klasörü çöpe taşınır.`;
    if (!window.confirm(msg)) return;
    setDeleting(true);
    const res = await deleteSkuAction(sku.id);
    setDeleting(false);
    if (res.ok) {
      setRemoved(true);
      toast.success(`${sku.code} silindi.`);
    } else {
      toast.error(res.error);
    }
  }

  if (removed) return null;

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground",
        selected && "ring-2 ring-primary",
      )}
    >
      <div className="relative aspect-square bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]">
        {imgFailed || !hasFile ? (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-8" />
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- Drive küçük resmi kimlik doğrulamalı kendi rotamızdan gelir
          <img
            src={`/api/drive/thumbnail/sku/${sku.id}?size=400`}
            alt={name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="size-full object-contain"
          />
        )}
        {selectable && (
          <label className="absolute left-2 top-2 flex cursor-pointer rounded-md bg-background/90 p-1.5 shadow-sm">
            <Checkbox
              checked={selected}
              onCheckedChange={(v) => onSelectChange?.(v === true)}
              aria-label={`${name} seç`}
            />
          </label>
        )}
        {sku.status === "draft" && (
          <Badge variant="secondary" className="absolute right-2 top-2">
            Taslak
          </Badge>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="min-w-0">
          {editable && editing ? (
            <input
              autoFocus
              value={draft}
              maxLength={200}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
                if (e.key === "Escape") {
                  cancelled.current = true;
                  setDraft(name);
                  e.currentTarget.blur();
                }
              }}
              className="h-7 w-full rounded-md border border-input bg-transparent px-1.5 text-sm font-medium outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              aria-label="Tasarım adı"
            />
          ) : editable ? (
            <button
              type="button"
              onClick={() => {
                setDraft(name);
                setEditing(true);
              }}
              title="Adı düzenlemek için tıklayın"
              className="block w-full truncate rounded-md px-1.5 py-0.5 text-left text-sm font-medium hover:bg-muted"
            >
              {name}
            </button>
          ) : (
            <p className="truncate px-1.5 py-0.5 text-sm font-medium">{name}</p>
          )}
          <div className="flex flex-wrap items-center gap-1 px-1.5 pt-0.5">
            <span className="font-mono text-xs text-muted-foreground">{sku.code}</span>
            {sku.files
              .filter((f) => f.status === "uploaded")
              .map((f) => (
                <Badge key={f.id} variant="outline" className="h-4 px-1.5 text-[10px] font-normal" title={f.fileName}>
                  {FILE_ROLE_LABELS[f.role]}
                </Badge>
              ))}
            {sku.files
              .filter((f) => f.status !== "uploaded")
              .map((f) => (
                <Badge
                  key={f.id}
                  variant={f.status === "failed" ? "destructive" : "secondary"}
                  className="h-4 px-1.5 text-[10px] font-normal"
                  title={`${f.fileName} — ${f.status === "failed" ? "yüklenemedi" : "yükleme bekliyor"}`}
                >
                  {FILE_ROLE_LABELS[f.role]} · {f.status === "failed" ? "hata" : "bekliyor"}
                </Badge>
              ))}
          </div>
        </div>

        <div role="radiogroup" aria-label="Mürekkep tonu" className="grid grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5">
          {INK_TONE_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={tone === o.value}
              disabled={!editable}
              onClick={() => changeTone(o.value)}
              className={cn(
                "rounded-md px-1 py-1 text-[11px] leading-tight font-medium transition-colors",
                tone === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {o.label}
            </button>
          ))}
        </div>

        {canDelete && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            className="self-start text-muted-foreground hover:text-destructive"
            disabled={deleting}
            onClick={remove}
          >
            <Trash2 /> {deleting ? "Siliniyor..." : "Sil"}
          </Button>
        )}

        {sku.listedWith.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {sku.listedWith.map((l) => (
              <Badge key={l.profileName} variant="outline" className="font-normal" title="Bu profille ilan var">
                {l.count > 1 ? `${l.profileName} ×${l.count}` : l.profileName}
              </Badge>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
