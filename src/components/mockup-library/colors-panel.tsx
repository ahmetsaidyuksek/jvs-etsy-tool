"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, Download, Pencil, Plus, Trash2, Wand2, X } from "lucide-react";
import { guessColor, guessColorHex, shadeForHex } from "@/lib/colors/guess";
import { deleteColorAction, importProfileColorsAction, moveColorAction, setColorSortAction, updateColorAction, type LibResult } from "@/app/(dashboard)/bos-mockuplar/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SingleSelect } from "@/components/profiles/multi-select";
import { useT } from "@/lib/i18n/client";
import { COLOR_SORTS, MAX_COLOR_NAME_LENGTH, SHADES, colorNameError, type ColorProfileOption, type ColorSort, type LibraryState, type MockupColorDTO, type Shade } from "@/lib/mockup-library/types";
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
      <HexInput
        value={c.hex}
        ariaLabel={t("mlib.colors.hexAria", { name: c.name })}
        disabled={busy}
        onCommit={(hex) => void run(updateColorAction(c.id, { hex }))}
      />
      {c.hex && guessColorHex(c.name) !== c.hex && (
        <Button type="button" size="icon-xs" variant="ghost" aria-label={t("mlib.colors.hexAuto")} title={t("mlib.colors.hexAuto")} disabled={busy} onClick={() => void run(updateColorAction(c.id, { hex: null }))}>
          <Wand2 />
        </Button>
      )}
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

/** Renk seçici: değişince (bırakınca) kaydeder. */
function HexInput({ value, ariaLabel, disabled, onCommit }: { value: string | null; ariaLabel: string; disabled?: boolean; onCommit: (hex: string) => void }) {
  const [local, setLocal] = useState<string | null>(null);
  const shown = local ?? value ?? "#cccccc";
  return (
    <input
      type="color"
      aria-label={ariaLabel}
      title={value ?? ""}
      disabled={disabled}
      value={shown.toLowerCase()}
      className="size-6 shrink-0 cursor-pointer rounded border bg-transparent p-0"
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => {
        if (local && local.toUpperCase() !== (value ?? "").toUpperCase()) onCommit(local.toUpperCase());
        setLocal(null);
      }}
    />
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
  onNewColor: (name: string, shade: Shade, hex?: string | null) => Promise<string | null>;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [shade, setShade] = useState<Shade>("light");
  // Addan otomatik renk ve ton; kullanici elle degistirirse otomatik guncelleme durur
  const [hex, setHex] = useState<string | null>(null);
  const [hexTouched, setHexTouched] = useState(false);
  const [shadeTouched, setShadeTouched] = useState(false);
  const guess = name.trim() ? guessColor(name) : null;

  function onNameChange(v: string) {
    setName(v);
    const g = v.trim() ? guessColor(v) : null;
    if (!hexTouched) setHex(g?.hex ?? null);
    if (!shadeTouched && g) setShade(shadeForHex(g.hex));
  }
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
    const id = await onNewColor(name.trim(), shade, hex);
    setBusy(false);
    if (id) {
      setName("");
      setHex(null);
      setHexTouched(false);
      setShadeTouched(false);
    }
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
          <Input id="color-new-name" className="w-52" value={name} maxLength={MAX_COLOR_NAME_LENGTH} placeholder={t("mlib.colors.newPlaceholder")} onChange={(e) => onNameChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && !err && (e.preventDefault(), void add())} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="color-new-hex" className="text-sm font-medium">
            {t("mlib.colors.hexLabel")}
          </label>
          <div className="flex h-8 items-center gap-2">
            <input
              id="color-new-hex"
              type="color"
              data-testid="color-new-hex"
              value={(hex ?? "#cccccc").toLowerCase()}
              className="size-8 cursor-pointer rounded border bg-transparent p-0"
              onChange={(e) => {
                setHex(e.target.value.toUpperCase());
                setHexTouched(true);
                if (!shadeTouched) setShade(shadeForHex(e.target.value));
              }}
            />
            <span className="w-40 text-xs text-muted-foreground" data-testid="color-new-hex-note">
              {hexTouched
                ? t("mlib.colors.hexManual", { hex: hex ?? "" })
                : guess
                  ? t(guess.source === "known" ? "mlib.colors.hexKnown" : "mlib.colors.hexWord", { hex: guess.hex })
                  : name.trim()
                    ? t("mlib.colors.hexNone")
                    : t("mlib.colors.hexHint")}
            </span>
            {hexTouched && (
              <Button type="button" size="icon-xs" variant="ghost" aria-label={t("mlib.colors.hexAuto")} title={t("mlib.colors.hexAuto")} onClick={() => (setHexTouched(false), setHex(guess?.hex ?? null))}>
                <Wand2 />
              </Button>
            )}
          </div>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="color-new-shade" className="text-sm font-medium">
            {t("mlib.colors.shadeLabel")}
          </label>
          <SingleSelect id="color-new-shade" className="w-28" value={shade} onChange={(v) => (setShade(v === "dark" ? "dark" : "light"), setShadeTouched(true))} options={SHADES.map((s) => ({ value: s, label: t(`mlib.shade.${s}`) }))} />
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
