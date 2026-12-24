"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Download, LayoutGrid, List, Pencil, Plus, Search, Trash2, Wand2, X } from "lucide-react";
import { guessColor, guessColorHex, shadeForHex } from "@/lib/colors/guess";
import { deleteColorAction, importProfileColorsAction, moveColorAction, setColorSortAction, updateColorAction, type LibResult } from "@/app/(dashboard)/mockup-templates/actions";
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
            maxLength={MAX_COLOR_NAME_LENGTH}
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

/** Kart görünümü: büyük renk alanı (tıklayınca renk seçici), ad (kalemle yeniden adlandır), kod, ton, mockup sayısı, sıra ve silme. */
function ColorCard({ c, first, last, busy, manual, run }: { c: MockupColorDTO; first: boolean; last: boolean; busy: boolean; manual: boolean; run: (p: Promise<LibResult>, ok?: string) => Promise<boolean> }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(c.name);
  const [local, setLocal] = useState<string | null>(null);
  const err = editing ? colorNameError(name, t) : null;
  const hex = local ?? c.hex ?? "#cccccc";

  async function saveName() {
    if (name.trim() === c.name) return setEditing(false);
    if (await run(updateColorAction(c.id, { name }), t("mlib.colors.renamedOk"))) setEditing(false);
  }

  return (
    <li className="flex flex-col overflow-hidden rounded-xl border bg-card shadow-xs" data-testid="color-card" data-color={c.name}>
      <label className="relative block h-20 cursor-pointer" style={{ background: hex }} title={t("mlib.colors.hexAria", { name: c.name })}>
        <input
          type="color"
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          aria-label={t("mlib.colors.hexAria", { name: c.name })}
          disabled={busy}
          value={hex.toLowerCase()}
          onChange={(e) => setLocal(e.target.value)}
          onBlur={() => {
            if (local && local.toUpperCase() !== (c.hex ?? "").toUpperCase()) void run(updateColorAction(c.id, { hex: local.toUpperCase() }));
            setLocal(null);
          }}
        />
        <span className="absolute top-1.5 right-1.5 rounded bg-background/85 px-1.5 py-0.5 font-mono text-[10px] text-foreground">{(c.hex ?? "").toUpperCase() || "—"}</span>
      </label>
      <div className="flex flex-1 flex-col gap-1.5 p-2">
        {editing ? (
          <div className="flex items-center gap-1">
            <Input
              className="h-7"
              value={name}
              maxLength={MAX_COLOR_NAME_LENGTH}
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
          </div>
        ) : (
          <button type="button" className="group flex items-center gap-1 text-left text-sm font-medium" onClick={() => setEditing(true)} aria-label={t("mlib.colors.rename", { name: c.name })}>
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            <Pencil className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
          </button>
        )}
        {err && <span className="text-xs text-destructive">{err}</span>}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(updateColorAction(c.id, { shade: c.shade === "dark" ? "light" : "dark" }))}
            className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs hover:bg-muted"
            title={t("mlib.colors.shadeLabel")}
          >
            <ShadeDot shade={c.shade} /> {t(`mlib.shade.${c.shade}`)}
          </button>
          <span className="ml-auto text-[11px] text-muted-foreground">{t("mlib.colors.mockupCount", { count: c.mockupCount })}</span>
        </div>
        <div className="mt-auto flex items-center gap-1 pt-1">
          {c.hex && guessColorHex(c.name) !== c.hex && (
            <Button type="button" size="icon-xs" variant="ghost" aria-label={t("mlib.colors.hexAuto")} title={t("mlib.colors.hexAuto")} disabled={busy} onClick={() => void run(updateColorAction(c.id, { hex: null }))}>
              <Wand2 />
            </Button>
          )}
          {manual && (
            <>
              <Button type="button" size="icon-xs" variant="ghost" aria-label={t("mlib.colors.up", { name: c.name })} disabled={busy || first} onClick={() => void run(moveColorAction(c.id, "up"))}>
                <ArrowLeft />
              </Button>
              <Button type="button" size="icon-xs" variant="ghost" aria-label={t("mlib.colors.down", { name: c.name })} disabled={busy || last} onClick={() => void run(moveColorAction(c.id, "down"))}>
                <ArrowRight />
              </Button>
            </>
          )}
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            className="ml-auto text-destructive"
            aria-label={t("mlib.colors.deleteAria", { name: c.name })}
            disabled={busy || c.mockupCount > 0}
            title={c.mockupCount > 0 ? t("mlib.colors.deleteBlocked") : t("mlib.colors.deleteTitle")}
            onClick={() => void run(deleteColorAction(c.id), t("mlib.colors.deleted"))}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
    </li>
  );
}

type ColorsView = "cards" | "table";
const VIEW_KEY = "colors-view";
const readView = (): ColorsView => {
  try {
    return localStorage.getItem(VIEW_KEY) === "table" ? "table" : "cards";
  } catch {
    return "cards";
  }
};
const viewListeners = new Set<() => void>();
const subscribeView = (cb: () => void) => (viewListeners.add(cb), () => void viewListeners.delete(cb));
function writeView(v: ColorsView) {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    // depolama kapali: yalnizca bu sayfada gecerli olmaz
  }
  viewListeners.forEach((l) => l());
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
  const view = useSyncExternalStore(subscribeView, readView, () => "cards" as ColorsView);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useBusyState(false);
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
  const query = q.trim().toLocaleLowerCase("tr");
  const shown = query ? colors.filter((c) => c.name.toLocaleLowerCase("tr").includes(query) || (c.hex ?? "").toLowerCase().includes(query)) : colors;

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
        <Button type="button" onClick={() => void add()} busy={busy} disabled={busy || !name.trim() || !!err} data-testid="color-add">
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
          <div className="relative ml-auto">
            <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="h-8 w-48 pl-8" value={q} placeholder={t("brand.colors.search")} aria-label={t("brand.colors.search")} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label={t("colorsPage.view")}>
            {(["cards", "table"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => writeView(v)}
                className={cn("inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
                data-testid={`colors-view-${v}`}
              >
                {v === "cards" ? <LayoutGrid className="size-3.5" /> : <List className="size-3.5" />} {t(`colorsPage.${v}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {colors.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("mlib.colors.empty")}</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("brand.colors.none")}</p>
      ) : view === "cards" ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-3" data-testid="colors-cards">
          {shown.map((c) => (
            <ColorCard key={c.id} c={c} first={c.id === colors[0]?.id} last={c.id === colors[colors.length - 1]?.id} busy={busy} manual={sort === "manual" && !q.trim()} run={run} />
          ))}
        </ul>
      ) : (
        <ul className="space-y-1.5" data-testid="colors-table">
          {shown.map((c) => (
            <ColorRow key={c.id} c={c} first={c.id === colors[0]?.id} last={c.id === colors[colors.length - 1]?.id} busy={busy} manual={sort === "manual" && !q.trim()} run={run} />
          ))}
        </ul>
      )}
    </div>
  );
}
