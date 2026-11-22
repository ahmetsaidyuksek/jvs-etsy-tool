"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { deleteColorAction, moveColorAction, updateColorAction, type LibResult } from "@/app/(dashboard)/bos-mockuplar/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SingleSelect } from "@/components/profiles/multi-select";
import { SHADES, SHADE_LABELS, colorNameError, type LibraryState, type MockupColorDTO, type Shade } from "@/lib/mockup-library/types";
import { cn } from "@/lib/utils";

export function ShadeDot({ shade }: { shade: Shade }) {
  return (
    <span
      aria-label={shade === "light" ? "Açık renk" : "Koyu renk"}
      title={shade === "light" ? "Açık renk" : "Koyu renk"}
      className={cn("inline-block size-3 shrink-0 rounded-full border", shade === "light" ? "bg-white" : "bg-neutral-900")}
    />
  );
}

function ColorRow({ c, first, last, busy, run }: { c: MockupColorDTO; first: boolean; last: boolean; busy: boolean; run: (p: Promise<LibResult>, ok?: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const err = editing ? colorNameError(name) : null;

  async function saveName() {
    if (name.trim() === c.name) return setEditing(false);
    if (await run(updateColorAction(c.id, { name }), "Renk yeniden adlandırıldı; mockup dosya adları yenilendi.")) setEditing(false);
  }

  return (
    <li className="flex flex-wrap items-center gap-2 rounded-md border px-2 py-1.5" data-testid="color-row" data-color={c.name}>
      <ShadeDot shade={c.shade} />
      {editing ? (
        <>
          <Input
            className="h-7 w-48"
            value={name}
            maxLength={40}
            autoFocus
            aria-label={`${c.name} adı`}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void saveName();
              if (e.key === "Escape") setEditing(false);
            }}
          />
          <Button type="button" size="icon-xs" variant="outline" aria-label="Kaydet" disabled={busy || !!err} onClick={() => void saveName()}>
            <Check />
          </Button>
          <Button type="button" size="icon-xs" variant="outline" aria-label="Vazgeç" disabled={busy} onClick={() => (setName(c.name), setEditing(false))}>
            <X />
          </Button>
          {err && <span className="text-xs text-destructive">{err}</span>}
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</span>
          <SingleSelect className="w-24" value={c.shade} onChange={(v) => void run(updateColorAction(c.id, { shade: v === "dark" ? "dark" : "light" }))} options={SHADES.map((s) => ({ value: s, label: SHADE_LABELS[s] }))} />
          <span className="w-24 text-right text-xs text-muted-foreground">{c.mockupCount} mockup</span>
          <Button type="button" size="icon-xs" variant="outline" aria-label={`${c.name} yukarı`} disabled={busy || first} onClick={() => void run(moveColorAction(c.id, "up"))}>
            <ArrowUp />
          </Button>
          <Button type="button" size="icon-xs" variant="outline" aria-label={`${c.name} aşağı`} disabled={busy || last} onClick={() => void run(moveColorAction(c.id, "down"))}>
            <ArrowDown />
          </Button>
          <Button type="button" size="icon-xs" variant="outline" aria-label={`${c.name} adını değiştir`} disabled={busy} onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="outline"
            className="text-destructive"
            aria-label={`${c.name} sil`}
            disabled={busy || c.mockupCount > 0}
            title={c.mockupCount > 0 ? "Bu rengi kullanan mockup'lar var; silinemez." : "Rengi sil"}
            onClick={() => void run(deleteColorAction(c.id), "Renk silindi.")}
          >
            <Trash2 />
          </Button>
        </>
      )}
    </li>
  );
}

/** Kütüphane renk listesi: ad + ton (açık/koyu), sıralama, yeniden adlandırma (mockup'lar ve dosya adları güncellenir), yalnızca kullanılmayan renk silinir. */
export function ColorsPanel({ colors, onState, onNewColor }: { colors: MockupColorDTO[]; onState: (s: LibraryState) => void; onNewColor: (name: string, shade: Shade) => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [shade, setShade] = useState<Shade>("light");
  const err = name.trim() ? colorNameError(name) : null;

  async function run(p: Promise<LibResult>, okMsg?: string): Promise<boolean> {
    setBusy(true);
    const res = await p;
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return false;
    }
    onState(res.data);
    if (okMsg) toast.success(okMsg);
    return true;
  }

  async function add() {
    setBusy(true);
    const id = await onNewColor(name.trim(), shade);
    setBusy(false);
    if (id) setName("");
  }

  return (
    <div className="space-y-4" data-testid="colors-panel">
      <p className="text-sm text-muted-foreground">
        Boş mockup renkleri profillerden bağımsızdır. Ad benzersizdir (büyük/küçük harf fark etmez). Bir rengi yeniden adlandırınca onu kullanan mockup&apos;ların dosya adları yenilenir; profillerdeki renk eşleşmesi korunur. Yalnızca kullanılmayan renk silinebilir.
      </p>
      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-3">
        <div className="space-y-1.5">
          <label htmlFor="color-new-name" className="text-sm font-medium">
            Yeni renk
          </label>
          <Input id="color-new-name" className="w-52" value={name} maxLength={40} placeholder="Ör. Black" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && !err && (e.preventDefault(), void add())} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="color-new-shade" className="text-sm font-medium">
            Ton
          </label>
          <SingleSelect id="color-new-shade" className="w-28" value={shade} onChange={(v) => setShade(v === "dark" ? "dark" : "light")} options={SHADES.map((s) => ({ value: s, label: SHADE_LABELS[s] }))} />
        </div>
        <Button type="button" onClick={() => void add()} disabled={busy || !name.trim() || !!err} data-testid="color-add">
          <Plus /> Renk ekle
        </Button>
        {err && <span className="text-xs text-destructive">{err}</span>}
      </div>
      {colors.length === 0 ? (
        <p className="text-sm text-muted-foreground">Henüz renk yok. Mockup yüklemek için önce renk ekleyin.</p>
      ) : (
        <ul className="space-y-1.5">
          {colors.map((c, i) => (
            <ColorRow key={c.id} c={c} first={i === 0} last={i === colors.length - 1} busy={busy} run={run} />
          ))}
        </ul>
      )}
    </div>
  );
}
