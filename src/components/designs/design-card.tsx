"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ImageOff } from "lucide-react";
import { renameDesignAction, setDesignInkToneAction } from "@/app/(dashboard)/niches/actions";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "cn";
import type { InkTone } from "@/lib/profiles/types";
import type { DesignCardDTO } from "./types";

export const INK_TONE_OPTIONS: { value: InkTone; label: string }[] = [
  { value: "light", label: "Açık mürekkep" },
  { value: "dark", label: "Koyu mürekkep" },
  { value: "any", label: "Her ikisi" },
];

type Props = {
  design: DesignCardDTO;
  /** Mockup sayfasında seçim kutusu göstermek için */
  selectable?: boolean;
  selected?: boolean;
  onSelectChange?: (selected: boolean) => void;
  /** Ad ve mürekkep tonu düzenlenebilir mi (varsayılan: evet) */
  editable?: boolean;
};

export function DesignCard({ design, selectable = false, selected = false, onSelectChange, editable = true }: Props) {
  const [tone, setTone] = useState<InkTone>(design.inkTone);
  const [name, setName] = useState(design.displayName);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(design.displayName);
  const [imgFailed, setImgFailed] = useState(false);
  const cancelled = useRef(false);

  // Sunucudan gelen değerler değişirse (ör. yeniden senkronizasyon) yerel durumu eşitle.
  const [prev, setPrev] = useState({ tone: design.inkTone, name: design.displayName });
  if (prev.tone !== design.inkTone || prev.name !== design.displayName) {
    setPrev({ tone: design.inkTone, name: design.displayName });
    setTone(design.inkTone);
    setName(design.displayName);
  }

  async function changeTone(next: InkTone) {
    if (next === tone) return;
    const before = tone;
    setTone(next);
    const res = await setDesignInkToneAction(design.id, next);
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
    const res = await renameDesignAction(design.id, next);
    if (!res.ok) {
      setName(before);
      setDraft(before);
      toast.error(res.error);
    }
  }

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border bg-card text-card-foreground",
        selected && "ring-2 ring-primary",
        design.isMissing && "opacity-80",
      )}
    >
      <div className="relative aspect-square bg-[repeating-conic-gradient(var(--muted)_0%_25%,transparent_0%_50%)] bg-[length:16px_16px]">
        {imgFailed ? (
          <div className="flex size-full items-center justify-center text-muted-foreground">
            <ImageOff className="size-8" />
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- Drive küçük resmi kimlik doğrulamalı kendi rotamızdan gelir
          <img
            src={`/api/drive/thumbnail/${design.id}?size=400`}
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
        {design.isMissing && (
          <Badge variant="destructive" className="absolute right-2 top-2">
            Eksik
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
          <p className="truncate px-1.5 text-xs text-muted-foreground" title={design.fileName}>
            {design.fileName}
          </p>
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

        {design.listedWith.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {design.listedWith.map((l) => (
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
