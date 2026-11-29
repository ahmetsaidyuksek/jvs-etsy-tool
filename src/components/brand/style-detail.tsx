"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowLeft, Check, Copy, Images, Pencil, Plus, Shirt, Trash2, Wand2 } from "lucide-react";
import { ModelDialog } from "@/components/catalog/model-dialog";
import {
  addColorsToLibraryAction,
  addStyleColorsAction,
  copyStyleColorsAction,
  createProfileFromStyleAction,
  deleteModelAction,
  deleteStyleColorsAction,
  updateStyleColorAction,
} from "@/app/(dashboard)/katalog/actions";
import { SingleSelect } from "@/components/profiles/multi-select";
import { guessColor, guessColorHex, shadeForHex } from "@/lib/colors/guess";
import type { StyleColorDTO } from "@/lib/brand-catalog/service";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { compareColors, formatCm, formatInches, normalizeColorName } from "@/lib/brand-catalog/catalog";
import type { CatalogShade, CatalogStyle } from "@/lib/brand-catalog/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { ColorSwatch } from "./color-swatch";

type ShadeFilter = "all" | "dark" | "light";
type Unit = "in" | "cm";

/** Yeni renk(ler): ad yazinca renk kodu ve ton otomatik; elle degistirilebilir. Virgul/satirla birden cok ad yapistirilabilir. */
function AddColors({ styleKey, siblings }: { styleKey: string; siblings: { key: string; label: string }[] }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [hex, setHex] = useState<string | null>(null);
  const [hexTouched, setHexTouched] = useState(false);
  const [shade, setShade] = useState<CatalogShade>("light");
  const [shadeTouched, setShadeTouched] = useState(false);
  const [from, setFrom] = useState(siblings[0]?.key ?? "");
  const names = name.split(/[,\n;]+/).map((n) => n.trim()).filter(Boolean);
  const multi = names.length > 1;
  const guess = !multi && names[0] ? guessColor(names[0]) : null;

  function onName(v: string) {
    setName(v);
    const parts = v.split(/[,\n;]+/).map((n) => n.trim()).filter(Boolean);
    const g = parts.length === 1 ? guessColor(parts[0]) : null;
    if (!hexTouched) setHex(g?.hex ?? null);
    if (!shadeTouched && g) setShade(shadeForHex(g.hex));
  }
  function reset() {
    setName("");
    setHex(null);
    setHexTouched(false);
    setShadeTouched(false);
  }
  function add() {
    if (names.length === 0) return;
    const items = multi ? names.map((n) => ({ name: n })) : [{ name: names[0], hex, shade: shadeTouched || hexTouched || guess ? shade : null }];
    start(async () => {
      const r = await addStyleColorsAction(styleKey, items);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.colors.added", { added: r.data.added, skipped: r.data.skipped }));
      reset();
      router.refresh();
    });
  }
  function copy() {
    if (!from) return;
    start(async () => {
      const r = await copyStyleColorsAction(from, styleKey);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.colors.added", { added: r.data.added, skipped: r.data.skipped }));
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-3" data-testid="catalog-add-color">
        <div className="space-y-1.5">
          <label htmlFor="cc-name" className="text-sm font-medium">
            {t("ctlg.colors.newLabel")}
          </label>
          <Input id="cc-name" className="w-72" value={name} maxLength={2000} placeholder={t("ctlg.colors.newPlaceholder")} onChange={(e) => onName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} />
        </div>
        {!multi && (
          <>
            <div className="space-y-1.5">
              <label htmlFor="cc-hex" className="text-sm font-medium">
                {t("mlib.colors.hexLabel")}
              </label>
              <div className="flex h-8 items-center gap-2">
                <input
                  id="cc-hex"
                  type="color"
                  data-testid="catalog-color-hex"
                  value={(hex ?? "#cccccc").toLowerCase()}
                  className="size-8 cursor-pointer rounded border bg-transparent p-0"
                  onChange={(e) => {
                    setHex(e.target.value.toUpperCase());
                    setHexTouched(true);
                    if (!shadeTouched) setShade(shadeForHex(e.target.value));
                  }}
                />
                <span className="w-40 text-xs text-muted-foreground">
                  {hexTouched
                    ? t("mlib.colors.hexManual", { hex: hex ?? "" })
                    : guess
                      ? t(guess.source === "known" ? "mlib.colors.hexKnown" : "mlib.colors.hexWord", { hex: guess.hex })
                      : names[0]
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
              <label htmlFor="cc-shade" className="text-sm font-medium">
                {t("mlib.colors.shadeLabel")}
              </label>
              <SingleSelect
                id="cc-shade"
                className="w-28"
                value={shade}
                onChange={(v) => (setShade(v === "dark" ? "dark" : "light"), setShadeTouched(true))}
                options={[
                  { value: "light", label: t("brand.colors.light") },
                  { value: "dark", label: t("brand.colors.dark") },
                ]}
              />
            </div>
          </>
        )}
        <Button type="button" onClick={add} disabled={pending || names.length === 0} data-testid="catalog-add-color-run">
          <Plus /> {multi ? t("ctlg.colors.addMany", { count: names.length }) : t("mlib.colors.add")}
        </Button>
        <p className="w-full text-xs text-muted-foreground">{t("ctlg.colors.newHint")}</p>
      </div>
      {siblings.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1.5">
            <label htmlFor="cc-copy" className="text-sm font-medium">
              {t("ctlg.colors.copyLabel")}
            </label>
            <SingleSelect id="cc-copy" className="w-96 max-w-full" value={from} onChange={setFrom} options={siblings.map((s) => ({ value: s.key, label: s.label }))} />
          </div>
          <Button type="button" variant="outline" onClick={copy} disabled={pending || !from}>
            <Copy /> {t("ctlg.colors.copyRun")}
          </Button>
        </div>
      )}
    </div>
  );
}

/** Kayitli rengin renk kodu: secip birakinca kaydeder. */
function RowHex({ c, busy, onSave }: { c: StyleColorDTO; busy: boolean; onSave: (hex: string | null) => void }) {
  const [local, setLocal] = useState<string | null>(null);
  return (
    <input
      type="color"
      aria-label={c.name}
      disabled={busy}
      value={(local ?? c.hex ?? "#cccccc").toLowerCase()}
      className="size-6 shrink-0 cursor-pointer rounded-full border bg-transparent p-0"
      onChange={(e) => setLocal(e.target.value)}
      onBlur={() => {
        if (local && local.toUpperCase() !== (c.hex ?? "").toUpperCase()) onSave(local.toUpperCase());
        setLocal(null);
      }}
    />
  );
}

export function StyleDetail({
  style,
  library,
  colors,
  siblings,
}: {
  style: CatalogStyle;
  library: { name: string; shade: "light" | "dark" }[];
  colors: StyleColorDTO[];
  siblings: { key: string; label: string }[];
}) {
  const t = useT();
  const router = useRouter();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState<ShadeFilter>("all");
  const [query, setQuery] = useState("");
  const [unit, setUnit] = useState<Unit>("in");
  const [pending, start] = useTransition();

  const visible = useMemo(() => {
    const q = normalizeColorName(query);
    return colors.filter((c) => (filter === "all" || c.shade === filter) && (!q || normalizeColorName(c.name).includes(q)));
  }, [colors, filter, query]);
  const names = useMemo(() => colors.filter((c) => selected.has(c.name)).map((c) => c.name), [colors, selected]);
  const fit = useMemo(() => compareColors(colors, library.map((l) => l.name)), [colors, library]);
  const hasChart = Object.keys(style.sizeChart).length > 0;

  const toggle = (name: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  const pick = (shade: ShadeFilter | "none") => setSelected(shade === "none" ? new Set() : new Set(colors.filter((c) => shade === "all" || c.shade === shade).map((c) => c.name)));

  const [editOpen, setEditOpen] = useState(false);
  function removeModel() {
    if (!window.confirm(t("ctlg.model.confirmDelete", { name: style.name, colors: colors.length }))) return;
    start(async () => {
      const r = await deleteModelAction(style.key);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.model.deleted"));
      router.push(`/katalog?cat=${encodeURIComponent(style.categoryId)}`);
    });
  }

  function saveColor(id: string, patch: { hex?: string | null; shade?: CatalogShade }) {
    start(async () => {
      const r = await updateStyleColorAction(id, patch);
      if (!r.ok) return void toast.error(r.error);
      router.refresh();
    });
  }
  function deleteSelected() {
    const ids = colors.filter((c) => selected.has(c.name)).map((c) => c.id);
    if (ids.length === 0) return;
    start(async () => {
      const r = await deleteStyleColorsAction(style.key, ids);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.colors.deleted", { count: r.data.deleted }));
      setSelected(new Set());
      router.refresh();
    });
  }

  function addMockups() {
    start(async () => {
      const r = await addColorsToLibraryAction(style.key, names);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("brand.actions.addMockupsDone", { added: r.data.added, skipped: r.data.skipped }));
      router.refresh();
    });
  }
  function createProfile() {
    start(async () => {
      const r = await createProfileFromStyleAction(style.key, names);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("brand.actions.createProfileDone", { name: r.data.name }));
      router.push(`/profiles/${r.data.id}`);
    });
  }

  const noneSelected = names.length === 0;
  const shadeFilters: { id: ShadeFilter; label: string }[] = [
    { id: "all", label: t("brand.colors.filterAll") },
    { id: "dark", label: t("brand.colors.filterDark") },
    { id: "light", label: t("brand.colors.filterLight") },
  ];

  return (
    <div className="space-y-6" data-testid="brand-style-detail">
      <div className="space-y-2">
        <Link href={`/katalog?cat=${encodeURIComponent(style.categoryId)}`} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2")}>
          <ArrowLeft className="size-4" />
          {t("ctlg.backToBrands", { name: style.category })}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            {style.brand} {style.style} <span className="font-normal text-muted-foreground">· {style.name}</span>
          </h1>
          <div className="ml-auto flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setEditOpen(true)} data-testid="model-edit">
              <Pencil /> {t("ctlg.model.edit")}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={removeModel}>
              <Trash2 /> {t("ctlg.model.delete")}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="outline">{style.category}</Badge>
          {style.kind && <Badge variant="outline">{style.kind}</Badge>}
          {style.audience && <Badge variant="outline">{style.audience}</Badge>}
        </div>
        <dl className="grid max-w-4xl gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          {style.fabric && (
            <>
              <dt className="text-muted-foreground">{t("brand.fabric")}</dt>
              <dd>{style.fabric}</dd>
            </>
          )}
          {style.fit && (
            <>
              <dt className="text-muted-foreground">{t("brand.fit")}</dt>
              <dd>{style.fit}</dd>
            </>
          )}
          {style.features && (
            <>
              <dt className="text-muted-foreground">{t("brand.features")}</dt>
              <dd>{style.features}</dd>
            </>
          )}
          <dt className="text-muted-foreground">{t("brand.sizesLabel")}</dt>
          <dd>{style.sizes.length ? style.sizes.join(", ") : "—"}</dd>
          {style.care && (
            <>
              <dt className="text-muted-foreground">{t("ctlg.model.care")}</dt>
              <dd>{style.care}</dd>
            </>
          )}
          {style.notes && (
            <>
              <dt className="text-muted-foreground">{t("ctlg.model.notes")}</dt>
              <dd className="whitespace-pre-line">{style.notes}</dd>
            </>
          )}
        </dl>
        {editOpen && <ModelDialog mode={{ kind: "edit", model: style }} open onOpenChange={setEditOpen} />}
        <p className="max-w-3xl text-xs text-muted-foreground">{t("ctlg.colorsNote")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {t("brand.colors.title")} <span className="text-sm font-normal text-muted-foreground">({colors.length})</span>
          </CardTitle>
          <AddColors styleKey={style.key} siblings={siblings} />
          {colors.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <div className="inline-flex rounded-lg border p-0.5" role="group">
              {shadeFilters.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn("rounded-md px-2.5 py-0.5 text-xs font-medium", filter === f.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <Input className="h-8 w-48" value={query} placeholder={t("brand.colors.search")} aria-label={t("brand.colors.search")} onChange={(e) => setQuery(e.target.value)} />
            <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
            <Button type="button" size="sm" variant="outline" onClick={() => pick("all")}>
              {t("brand.colors.selectAll")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => pick("dark")}>
              {t("brand.colors.selectDark")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => pick("light")}>
              {t("brand.colors.selectLight")}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={noneSelected} onClick={() => pick("none")}>
              {t("brand.colors.selectNone")}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={noneSelected || pending} onClick={deleteSelected} data-testid="catalog-delete-colors">
              <Trash2 /> {t("ctlg.colors.deleteSelected")}
            </Button>
            <span className="ml-auto text-sm text-muted-foreground" data-testid="brand-selected">
              {t("brand.colors.selected", { count: names.length })}
            </span>
          </div>
          )}
        </CardHeader>
        <CardContent>
          {visible.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{colors.length === 0 ? t("ctlg.colors.empty") : t("brand.colors.none")}</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2" data-testid="brand-colors">
              {visible.map((c) => {
                const on = selected.has(c.name);
                return (
                  <li key={c.id} className={cn("flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-sm transition-colors", on && "border-primary bg-primary/10")} data-testid="catalog-color">
                    <RowHex c={c} busy={pending} onSave={(hex) => saveColor(c.id, { hex })} />
                    <button type="button" aria-pressed={on} onClick={() => toggle(c.name)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                      <span className="min-w-0 flex-1 break-words leading-tight">{c.name}</span>
                      {on && <Check className="size-4 shrink-0 text-primary" />}
                    </button>
                    {c.hex && guessColorHex(c.name) && guessColorHex(c.name) !== c.hex && (
                      <button type="button" className="text-muted-foreground hover:text-foreground" aria-label={t("mlib.colors.hexAuto")} title={t("mlib.colors.hexAuto")} onClick={() => saveColor(c.id, { hex: null })}>
                        <Wand2 className="size-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="shrink-0 rounded-md border px-1.5 py-0.5 text-xs hover:bg-muted"
                      title={t("ctlg.colors.toggleShade")}
                      onClick={() => saveColor(c.id, { shade: c.shade === "dark" ? "light" : "dark" })}
                    >
                      {c.shade === "dark" ? t("brand.colors.dark") : t("brand.colors.light")}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("brand.actions.title")}</CardTitle>
          {noneSelected && <CardDescription>{t("brand.actions.needColors")}</CardDescription>}
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Button type="button" disabled={noneSelected || pending} onClick={addMockups} data-testid="brand-add-mockups">
              <Images className="size-4" />
              {pending ? t("brand.actions.working") : t("brand.actions.addMockups")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("brand.actions.addMockupsHint")}</p>
          </div>
          <div className="space-y-2">
            <Button type="button" variant="outline" disabled={noneSelected || pending} onClick={createProfile} data-testid="brand-create-profile">
              <Shirt className="size-4" />
              {t("brand.actions.createProfile")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("brand.actions.createProfileHint")}</p>
          </div>
        </CardContent>
      </Card>

      {hasChart && (
      <Card>
        <CardHeader>
          <CardTitle>{t("brand.chart.title")}</CardTitle>
          <div className="flex items-center gap-2 pt-1">
            {(["in", "cm"] as const).map((u) => (
              <Button key={u} type="button" size="sm" variant={unit === u ? "default" : "outline"} aria-pressed={unit === u} onClick={() => setUnit(u)}>
                {u === "in" ? t("brand.chart.unitIn") : t("brand.chart.unitCm")}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-2">
          <Table data-testid="brand-chart">
            <TableHeader>
              <TableRow>
                <TableHead>{t("brand.chart.size")}</TableHead>
                <TableHead className="text-right">{t("brand.chart.width")}</TableHead>
                <TableHead className="text-right">{t("brand.chart.length")}</TableHead>
                <TableHead className="text-right">{t("brand.chart.sleeve")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {style.sizes.map((s) => {
                const r = style.sizeChart[s];
                if (!r) return null;
                const f = (v: number) => (unit === "in" ? formatInches(v) : formatCm(v));
                return (
                  <TableRow key={s}>
                    <TableCell className="font-medium">{s}</TableCell>
                    <TableCell className="text-right tabular-nums">{f(r.width)}</TableCell>
                    <TableCell className="text-right tabular-nums">{f(r.length)}</TableCell>
                    <TableCell className="text-right tabular-nums">{f(r.sleeve)}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <p className="text-xs text-muted-foreground">{t("brand.chart.note")}</p>
        </CardContent>
      </Card>
      )}

      <Card data-testid="brand-fit">
        <CardHeader>
          <CardTitle>{t("brand.fitCheck.title")}</CardTitle>
          <CardDescription>
            {t("brand.fitCheck.hint")} {t("brand.fitCheck.matched", { matched: fit.matched, total: colors.length })}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <h3 className="text-sm font-medium">{t("brand.fitCheck.missingTitle", { count: fit.missing.length })}</h3>
            {fit.missing.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("brand.fitCheck.allMatched")}</p>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">{t("brand.fitCheck.missingHint")}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {fit.missing.map((c) => (
                    <li key={c.name} className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs">
                      <ColorSwatch name={c.name} hex={c.hex} className="size-3" />
                      {c.name}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-medium">{t("brand.fitCheck.notOfferedTitle", { count: fit.notOffered.length })}</h3>
            {fit.notOffered.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("brand.fitCheck.none")}</p>
            ) : (
              <>
                <p className="text-xs text-muted-foreground">{t("brand.fitCheck.notOfferedHint")}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {fit.notOffered.map((n) => (
                    <li key={n} className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs">
                      <ColorSwatch name={n} />
                      {n}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
