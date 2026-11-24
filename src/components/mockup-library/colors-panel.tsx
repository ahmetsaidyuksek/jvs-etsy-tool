"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, Download, Pencil, Plus, Trash2, X } from "lucide-react";
import { deleteColorAction, importProfileColorsAction, moveColorAction, setColorSortAction, updateColorAction, type LibResult } from "@/app/(dashboard)/bos-mockuplar/actions";
import { Button } from "@/components/ui/button";
import { ColorSwatch } from "@/components/brand/color-swatch";
import { Input } from "@/components/ui/input";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import { COLOR_SORTS, SHADES, colorNameError, type ColorProfileOption, type ColorSort, type LibraryState, type MockupColorDTO, type Shade } from "@/lib/mockup-library/types";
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

function ColorRow({ c, first, last, busy, manual, run }: { c: MockupColorDTO; first: boolean; last: boolean; busy: boolean; manual: boolean; run: (p: Promise<LibResult>, ok?: string) => Promise<boolean> }) {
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
      <ColorSwatch name={c.name} />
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
          {manual && (
            <>
              <Button type="button" size="icon-xs" variant="outline" aria-label={t("mlib.colors.up", { name: c.name })} disabled={busy || first} onClick={() => void run(moveColorAction(c.id, "up"))}>
                <ArrowUp />
              </Button>
              <Button type="button" size="icon-xs" variant="outline" aria-label={t("mlib.colors.down", { name: c.name })} disabled={busy || last} onClick={() => void run(moveColorAction(c.id, "down"))}>
                <ArrowDown />
              </Button>
            </>
          )}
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
export function ColorsPanel({
  colors,
  sort = "manual",
  profiles = [],
  onState,
  onNewColor,
}: {
  colors: MockupColorDTO[];
  sort?: ColorSort;
  profiles?: ColorProfileOption[];
  onState: (s: LibraryState) => void;
  onNewColor: (name: string, shade: Shade) => Promise<string | null>;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [shade, setShade] = useState<Shade>("light");
  const err = name.trim() ? colorNameError(name, t) : null;
  const [profileId, setProfileId] = useState(profiles[0]?.id ?? "");
  const darkCount = colors.filter((c) => c.shade === "dark").length;

  async function importFromProfile() {
    if (!profileId) return;
    setBusy(true);
    const res = await importProfileColorsAction(profileId);
    setBusy(false);
    if (!res.ok) return void toast.error(res.error);
    onState(res.data.state);
    toast.success(t("mlib.colors.importedOk", { added: res.data.added, skipped: res.data.skipped }));
  }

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
      {profiles.length > 0 && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-3" data-testid="color-import">
          <div className="space-y-1.5">
            <label htmlFor="color-import-profile" className="text-sm font-medium">
              {t("mlib.colors.importLabel")}
            </label>
            <SingleSelect
              id="color-import-profile"
              className="w-72"
              value={profileId}
              onChange={setProfileId}
              options={profiles.map((p) => ({ value: p.id, label: t("mlib.colors.importOption", { name: p.name, count: p.colorCount }) }))}
            />
          </div>
          <Button type="button" variant="outline" onClick={() => void importFromProfile()} disabled={busy || !profileId} data-testid="color-import-run">
            <Download /> {t("mlib.colors.importRun")}
          </Button>
          <span className="text-xs text-muted-foreground">{t("mlib.colors.importHint")}</span>
        </div>
      )}
      {colors.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" data-testid="color-sort">
          <label htmlFor="color-sort" className="text-sm font-medium">
            {t("mlib.colors.sortLabel")}
          </label>
          <SingleSelect
            id="color-sort"
            className="w-52"
            value={sort}
            onChange={(v) => void run(setColorSortAction(v))}
            options={COLOR_SORTS.map((m) => ({ value: m, label: t(`mlib.colors.sort.${m}`) }))}
          />
          <span className="text-xs text-muted-foreground">
            {t("mlib.colors.summary", { total: colors.length, dark: darkCount, light: colors.length - darkCount })}
            {sort === "manual" ? "" : " · " + t("mlib.colors.autoSortHint")}
          </span>
        </div>
      )}
      {colors.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("mlib.colors.empty")}</p>
      ) : (
        <ul className="space-y-1.5">
          {colors.map((c, i) => (
            <ColorRow key={c.id} c={c} first={i === 0} last={i === colors.length - 1} busy={busy} manual={sort === "manual"} run={run} />
          ))}
        </ul>
      )}
    </div>
  );
}
