"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { deleteColorAction, moveColorAction, updateColorAction, type LibResult } from "@/app/(dashboard)/bos-mockuplar/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import { SHADES, colorNameError, type LibraryState, type MockupColorDTO, type Shade } from "@/lib/mockup-library/types";
import { cn } from "@/lib/utils";

export function ShadeDot({ shade }: { shade: Shade }) {
  const t = useT();
  const label = shade === "light" ? t("mlib.shade.lightAria") : t("mlib.shade.darkAria");
  return (
    <span
      aria-label={label}
      title={label}
      className={cn("inline-block size-3 shrink-0 rounded-full border", shade === "light" ? "bg-white" : "bg-neutral-900")}
    />
  );
}

function ColorRow({ c, first, last, busy, run }: { c: MockupColorDTO; first: boolean; last: boolean; busy: boolean; run: (p: Promise<LibResult>, ok?: string) => Promise<boolean> }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const err = editing ? colorNameError(name, t) : null;

  async function saveName() {
    if (name.trim() === c.name) return setEditing(false);
    if (await run(updateColorAction(c.id, { name }), t("mlib.colors.renamedOk"))) setEditing(false);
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
            aria-label={t("mlib.colors.nameAria", { name: c.name })}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void saveName();
              if (e.key === "Escape") setEditing(false);
            }}
          />
          <Button type="button" size="icon-xs" variant="outline" aria-label={t("mlib.colors.save")} disabled={busy || !!err} onClick={() => void saveName()}>
            <Check />
          </Button>
          <Button type="button" size="icon-xs" variant="outline" aria-label={t("mlib.colors.cancel")} disabled={busy} onClick={() => (setName(c.name), setEditing(false))}>
            <X />
          </Button>
          {err && <span className="text-xs text-destructive">{err}</span>}
        </>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.name}</span>
          <SingleSelect className="w-24" value={c.shade} onChange={(v) => void run(updateColorAction(c.id, { shade: v === "dark" ? "dark" : "light" }))} options={SHADES.map((s) => ({ value: s, label: t(`mlib.shade.${s}`) }))} />
          <span className="w-24 text-right text-xs text-muted-foreground">{t("mlib.colors.mockupCount", { count: c.mockupCount })}</span>
          <Button type="button" size="icon-xs" variant="outline" aria-label={t("mlib.colors.up", { name: c.name })} disabled={busy || first} onClick={() => void run(moveColorAction(c.id, "up"))}>
            <ArrowUp />
          </Button>
          <Button type="button" size="icon-xs" variant="outline" aria-label={t("mlib.colors.down", { name: c.name })} disabled={busy || last} onClick={() => void run(moveColorAction(c.id, "down"))}>
            <ArrowDown />
          </Button>
          <Button type="button" size="icon-xs" variant="outline" aria-label={t("mlib.colors.rename", { name: c.name })} disabled={busy} onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="outline"
            className="text-destructive"
            aria-label={t("mlib.colors.deleteAria", { name: c.name })}
            disabled={busy || c.mockupCount > 0}
            title={c.mockupCount > 0 ? t("mlib.colors.deleteBlocked") : t("mlib.colors.deleteTitle")}
            onClick={() => void run(deleteColorAction(c.id), t("mlib.colors.deleted"))}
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
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [shade, setShade] = useState<Shade>("light");
  const err = name.trim() ? colorNameError(name, t) : null;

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
        {t("mlib.colors.intro")}
      </p>
      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-3">
        <div className="space-y-1.5">
          <label htmlFor="color-new-name" className="text-sm font-medium">
            {t("mlib.colors.newColor")}
          </label>
          <Input id="color-new-name" className="w-52" value={name} maxLength={40} placeholder={t("mlib.colors.newPlaceholder")} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && !err && (e.preventDefault(), void add())} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="color-new-shade" className="text-sm font-medium">
            {t("mlib.colors.shadeLabel")}
          </label>
          <SingleSelect id="color-new-shade" className="w-28" value={shade} onChange={(v) => setShade(v === "dark" ? "dark" : "light")} options={SHADES.map((s) => ({ value: s, label: t(`mlib.shade.${s}`) }))} />
        </div>
        <Button type="button" onClick={() => void add()} disabled={busy || !name.trim() || !!err} data-testid="color-add">
          <Plus /> {t("mlib.colors.add")}
        </Button>
        {err && <span className="text-xs text-destructive">{err}</span>}
      </div>
      {colors.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("mlib.colors.empty")}</p>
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
