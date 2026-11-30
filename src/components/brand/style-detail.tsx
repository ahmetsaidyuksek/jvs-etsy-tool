"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Copy, Palette, Pencil, Shirt, Trash2 } from "lucide-react";
import { ModelDialog } from "@/components/catalog/model-dialog";
import { ModelCosts, ModelMatrix } from "@/components/catalog/model-matrix";
import { ModelMedia } from "@/components/catalog/model-media";
import type { ModelMediaDTO } from "@/lib/brand-catalog/media-core";
import type { ModelMockupStatus } from "@/lib/brand-catalog/mockup-match";
import { TaxonomyField } from "@/components/catalog/taxonomy-field";
import { Crumbs } from "@/components/catalog/catalog-cards";
import { addStyleColorsAction, copyStyleColorsAction, deleteModelAction, removeStyleColorsAction, setModelTaxonomyAction } from "@/app/(dashboard)/katalog/actions";
import { SingleSelect } from "@/components/profiles/multi-select";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCm, formatInches, normalizeColorName } from "@/lib/brand-catalog/catalog";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { COLOR_ORDERS, sortColors, type ColorOrder } from "@/lib/brand-catalog/model-core";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { ColorSwatch } from "./color-swatch";

type ShadeFilter = "all" | "dark" | "light";
type Show = "all" | "on" | "off";
type Unit = "in" | "cm";

/**
 * Model sayfasi. Renkler ORTAK listeden secilir (Katalog -> Renkler); burada yeni renk olusturulmaz.
 * Kutucuga tiklamak rengi modele ekler / modelden cikarir (aninda kaydedilir).
 */
export function StyleDetail({ style, colors, all, siblings, media, driveConnected, mockupStatus }: { style: CatalogStyle; colors: SharedColorDTO[]; all: SharedColorDTO[]; siblings: { key: string; label: string }[]; media: ModelMediaDTO[]; driveConnected: boolean; mockupStatus: ModelMockupStatus }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [filter, setFilter] = useState<ShadeFilter>("all");
  const [show, setShow] = useState<Show>("all");
  const [order, setOrder] = useState<ColorOrder>("alpha");
  const [query, setQuery] = useState("");
  const [unit, setUnit] = useState<Unit>("in");
  const [from, setFrom] = useState(siblings[0]?.key ?? "");
  const [editOpen, setEditOpen] = useState(false);
  // Iyimser durum: tiklama aninda isaretlenir, sunucu yanitiyla esitlenir.
  const [optimistic, setOptimistic] = useState<Map<string, boolean>>(new Map());

  const onSet = useMemo(() => new Set(colors.map((c) => c.id)), [colors]);
  const isOn = (id: string) => optimistic.get(id) ?? onSet.has(id);
  const visible = useMemo(() => {
    const q = normalizeColorName(query);
    return sortColors(all, order).filter((c) => {
      const on = optimistic.get(c.id) ?? onSet.has(c.id);
      return (filter === "all" || c.shade === filter) && (show === "all" || (show === "on" ? on : !on)) && (!q || normalizeColorName(c.name).includes(q));
    });
  }, [all, order, filter, show, query, optimistic, onSet]);
  const hasChart = Object.keys(style.sizeChart).length > 0;

  function apply(ids: string[], on: boolean) {
    if (ids.length === 0) return;
    setOptimistic((m) => {
      const n = new Map(m);
      for (const id of ids) n.set(id, on);
      return n;
    });
    start(async () => {
      const r = on ? await addStyleColorsAction(style.key, ids) : await removeStyleColorsAction(style.key, ids);
      if (!r.ok) toast.error(r.error);
      router.refresh();
      setOptimistic((m) => {
        const n = new Map(m);
        for (const id of ids) n.delete(id);
        return n;
      });
    });
  }
  const bulk = (on: boolean) => apply(visible.filter((c) => isOn(c.id) !== on).map((c) => c.id), on);

  function copy() {
    if (!from) return;
    start(async () => {
      const r = await copyStyleColorsAction(from, style.key);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.colors.added", { added: r.data.added, skipped: r.data.skipped }));
      router.refresh();
    });
  }
  function removeModel() {
    if (!window.confirm(t("ctlg.model.confirmDelete", { name: style.name, colors: colors.length }))) return;
    start(async () => {
      const r = await deleteModelAction(style.key);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.model.deleted"));
      router.push(`/katalog?brand=${encodeURIComponent(style.brandId)}`);
    });
  }

  const seg = <V extends string>(value: V, set: (v: V) => void, opts: { id: V; label: string }[]) => (
    <div className="inline-flex rounded-lg border p-0.5" role="group">
      {opts.map((f) => (
        <button key={f.id} type="button" aria-pressed={value === f.id} onClick={() => set(f.id)} className={cn("rounded-md px-2.5 py-0.5 text-xs font-medium", value === f.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
          {f.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-6" data-testid="brand-style-detail">
      <div className="space-y-2">
        <Crumbs
          items={[
            { label: t("ctlg.title"), href: "/katalog" },
            { label: style.category, href: `/katalog?cat=${encodeURIComponent(style.categoryId)}` },
            { label: style.brand, href: `/katalog?brand=${encodeURIComponent(style.brandId)}` },
            { label: style.style || style.name },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            {style.brand} {style.style} <span className="font-normal text-muted-foreground">· {style.name}</span>
          </h1>
          <div className="ml-auto flex gap-2">
            <Link href={`/katalog/profil-olustur?model=${encodeURIComponent(style.key)}`} className={cn(buttonVariants({ size: "sm" }))} data-testid="model-compose">
              <Shirt /> {t("ctlg.multi.title")}
            </Link>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditOpen(true)} data-testid="model-edit">
              <Pencil /> {t("ctlg.model.edit")}
            </Button>
            <Button type="button" size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={removeModel}>
              <Trash2 /> {t("ctlg.model.delete")}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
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
        {editOpen && <ModelDialog mode={{ kind: "edit", model: style }} open onOpenChange={setEditOpen} colors={all} categoryTaxonomyId={style.categoryTaxonomyId ?? null} />}
        <div className="max-w-4xl rounded-lg border p-3" data-testid="model-taxonomy">
          <p className="mb-1.5 text-sm font-medium">{t("ctlg.tax.title")}</p>
          <TaxonomyField
            value={style.ownTaxonomyId ?? null}
            fallback={style.categoryTaxonomyId ?? null}
            onChange={(id) =>
              start(async () => {
                const r = await setModelTaxonomyAction(style.key, id);
                if (!r.ok) return void toast.error(r.error);
                router.refresh();
              })
            }
          />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {t("brand.colors.title")}{" "}
            <span className="text-sm font-normal text-muted-foreground" data-testid="model-color-count">
              {t("ctlg.pick.count", { on: colors.length, total: all.length })}
            </span>
          </CardTitle>
          <CardDescription>
            {t("ctlg.pick.hint")}{" "}
            <Link href="/renkler" className="text-primary hover:underline">
              {t("ctlg.colorsCard.title")}
            </Link>
          </CardDescription>
          {all.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {seg(show, setShow, [
                { id: "all", label: t("ctlg.pick.showAll") },
                { id: "on", label: t("ctlg.pick.showOn") },
                { id: "off", label: t("ctlg.pick.showOff") },
              ])}
              {seg(filter, setFilter, [
                { id: "all", label: t("brand.colors.filterAll") },
                { id: "dark", label: t("brand.colors.filterDark") },
                { id: "light", label: t("brand.colors.filterLight") },
              ])}
              <SingleSelect className="w-40" value={order} onChange={(v) => setOrder(v as ColorOrder)} options={COLOR_ORDERS.map((o) => ({ value: o, label: t(`ctlg.order.${o}`) }))} />
              <Input className="h-8 w-48" value={query} placeholder={t("brand.colors.search")} aria-label={t("brand.colors.search")} onChange={(e) => setQuery(e.target.value)} />
              <span className="mx-1 hidden h-5 w-px bg-border sm:block" />
              <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => bulk(true)} data-testid="model-colors-all">
                {t("ctlg.pick.addVisible", { count: visible.filter((c) => !isOn(c.id)).length })}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => bulk(false)}>
                {t("ctlg.pick.removeVisible", { count: visible.filter((c) => isOn(c.id)).length })}
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {all.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
              <Palette className="size-6" />
              {t("ctlg.pick.noShared")}
              <Link href="/renkler" className="font-medium text-primary hover:underline">
                {t("ctlg.colorsCard.open")}
              </Link>
            </div>
          ) : visible.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("brand.colors.none")}</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2" data-testid="brand-colors">
              {visible.map((c) => {
                const on = isOn(c.id);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => apply([c.id], !on)}
                      className={cn("flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm transition-colors", on ? "border-primary bg-primary/10" : "text-muted-foreground hover:bg-muted")}
                      data-testid="catalog-color"
                    >
                      <span className="size-6 shrink-0 rounded-full border" style={{ background: c.hex ?? "#ccc" }} />
                      <span className={cn("min-w-0 flex-1 break-words leading-tight", on && "font-medium text-foreground")}>{c.name}</span>
                      {on && <Check className="size-4 shrink-0 text-primary" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {siblings.length > 0 && (
            <div className="flex flex-wrap items-end gap-2 border-t pt-3">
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
        </CardContent>
      </Card>

      <ModelCosts key={JSON.stringify(style.costs ?? {}) + style.sizes.join()} style={style} />
      <ModelMedia style={style} colors={colors} initial={media} driveConnected={driveConnected} />
      <ModelMatrix key={(style.unavailable ?? []).join() + style.sizes.join() + colors.length} style={style} colors={colors} />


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

      {colors.length > 0 && (
        <Card data-testid="brand-fit">
          <CardHeader>
            <CardTitle>{t("ctlg.mock.title")}</CardTitle>
            <CardDescription>
              {t("ctlg.mock.matched", { count: mockupStatus.matched.length })}
              {mockupStatus.missingColors.length === 0 && mockupStatus.noBox.length === 0 ? " · " + t("ctlg.mock.allGood") : ""}
            </CardDescription>
          </CardHeader>
          {(mockupStatus.missingColors.length > 0 || mockupStatus.noBox.length > 0) && (
            <CardContent className="space-y-3 text-sm">
              {mockupStatus.noBox.length > 0 && (
                <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2" data-testid="model-nobox">
                  <p className="font-medium text-amber-700 dark:text-amber-400">{t("ctlg.mock.noBoxTitle", { count: mockupStatus.noBox.length })}</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {mockupStatus.noBox.map((m) => (
                      <li key={m.id} className="rounded-full border bg-background px-2 py-0.5 text-xs" title={m.fileName}>
                        {m.colorName}
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">{t("ctlg.mock.noBoxHint")}</p>
                </div>
              )}
              {mockupStatus.missingColors.length > 0 && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">{t("ctlg.mock.missingTitle", { count: mockupStatus.missingColors.length })}</p>
                  <ul className="flex flex-wrap gap-1.5">
                    {mockupStatus.missingColors.map((n) => (
                      <li key={n} className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs">
                        <ColorSwatch name={n} hex={colors.find((c) => c.name === n)?.hex ?? null} className="size-3" />
                        {n}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <Link href="/bos-mockuplar" className="text-sm text-primary hover:underline">
                {t("nav.items.blankMockups")} →
              </Link>
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
