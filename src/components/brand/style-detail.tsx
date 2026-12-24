"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import Link from "@/components/ui/navigation-link";
import { useRouter } from "@/lib/ux/router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Palette, Pencil, Shirt, Trash2 } from "lucide-react";
import { FlexibleSpecSummary } from "@/components/catalog/flexible-spec-editor";
import { ModelDialog } from "@/components/catalog/model-dialog";
import { ModelCosts, ModelMatrix } from "@/components/catalog/model-matrix";
import { ModelMedia } from "@/components/catalog/model-media";
import type { ModelMediaDTO } from "@/lib/brand-catalog/media-core";
import type { ModelMockupStatus } from "@/lib/brand-catalog/mockup-match";
import { MockupStatusTable } from "@/components/catalog/mockup-status-table";
import { TaxonomyField } from "@/components/catalog/taxonomy-field";
import { Crumbs, type Crumb } from "@/components/catalog/catalog-cards";
import { deleteModelAction, setModelTaxonomyAction } from "@/app/(dashboard)/catalog/actions";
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

type ShadeFilter = "all" | "dark" | "light";
type Unit = "in" | "cm";

/**
 * Model sayfasi. Renkler ORTAK listeden secilir (Katalog -> Renkler); burada yeni renk olusturulmaz.
 * Kutucuga tiklamak rengi modele ekler / modelden cikarir (aninda kaydedilir).
 */
export function StyleDetail({ style, colors, all, media, driveConnected, mockupStatus, storeName, categoryCrumbs }: { categoryCrumbs?: Crumb[]; style: CatalogStyle; colors: SharedColorDTO[]; all: SharedColorDTO[]; media: ModelMediaDTO[]; driveConnected: boolean; mockupStatus: ModelMockupStatus; storeName: string }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [filter, setFilter] = useState<ShadeFilter>("all");
  const [order, setOrder] = useState<ColorOrder>("alpha");
  const [query, setQuery] = useState("");
  const [unit, setUnit] = useState<Unit>("in");
  const [editOpen, setEditOpen] = useState(false);
  // Yalnizca modele eklenmis renkler gosterilir (ekleme/cikarma "Duzenle" penceresinden).
  const visible = useMemo(() => {
    const q = normalizeColorName(query);
    return sortColors(colors, order).filter((c) => (filter === "all" || c.shade === filter) && (!q || normalizeColorName(c.name).includes(q)));
  }, [colors, order, filter, query]);
  const hasChart = Object.keys(style.sizeChart).length > 0;


  function removeModel() {
    if (!window.confirm(t("ctlg.model.confirmDelete", { name: style.name, colors: colors.length }))) return;
    start(async () => {
      const r = await deleteModelAction(style.key);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("ctlg.model.deleted"));
      router.push(style.subcategoryId ? `/catalog?cat=${encodeURIComponent(style.categoryId)}&sub=${encodeURIComponent(style.subcategoryId)}${style.brand.toLowerCase() === "unbranded" ? "" : `&brand=${encodeURIComponent(style.brandId)}`}` : `/catalog?brand=${encodeURIComponent(style.brandId)}`);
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
            { label: t("ctlg.title"), href: "/catalog" },
            ...(categoryCrumbs ?? [
              { label: style.category, href: `/catalog?cat=${encodeURIComponent(style.categoryId)}` },
              ...(style.subcategoryId ? [{ label: style.subcategory ?? "", href: `/catalog?cat=${encodeURIComponent(style.categoryId)}&sub=${encodeURIComponent(style.subcategoryId)}` }] : []),
            ]),
            ...(style.brand.toLowerCase() === "unbranded" ? [] : [{ label: style.brand, href: style.subcategoryId ? `/catalog?cat=${encodeURIComponent(style.categoryId)}&sub=${encodeURIComponent(style.subcategoryId)}&brand=${encodeURIComponent(style.brandId)}` : `/catalog?brand=${encodeURIComponent(style.brandId)}` }]),
            { label: style.style || style.name },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">
            {style.brand} {style.style} <span className="font-normal text-muted-foreground">· {style.name}</span>
          </h1>
          <div className="ml-auto flex gap-2">
            <Link href={`/catalog/create-profile?model=${encodeURIComponent(style.key)}`} className={cn(buttonVariants({ size: "sm" }))} data-testid="model-compose">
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
          <Badge variant="secondary">{t(`ctlg.age.${style.ageGroup}`)}</Badge>
          {style.audience.map((a) => (
            <Badge key={a} variant="outline">
              {t(`ctlg.gender.${a as "Male" | "Female"}`)}
            </Badge>
          ))}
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
          {!style.productSpec&&<>          <dt className="text-muted-foreground">{t("brand.sizesLabel")}</dt>
          <dd>{style.sizes.length ? style.sizes.join(", ") : "—"}</dd></>}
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
              ({colors.length})
            </span>
          </CardTitle>
          {colors.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {seg(filter, setFilter, [
                { id: "all", label: t("brand.colors.filterAll") },
                { id: "dark", label: t("brand.colors.filterDark") },
                { id: "light", label: t("brand.colors.filterLight") },
              ])}
              <SingleSelect className="w-40" value={order} onChange={(v) => setOrder(v as ColorOrder)} options={COLOR_ORDERS.map((o) => ({ value: o, label: t(`ctlg.order.${o}`) }))} />
              <Input className="h-8 w-48" value={query} placeholder={t("brand.colors.search")} aria-label={t("brand.colors.search")} onChange={(e) => setQuery(e.target.value)} />
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {colors.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground" data-testid="model-no-colors">
              <Palette className="size-6" />
              {all.length === 0 ? t("ctlg.pick.noShared") : t("ctlg.pick.noneOnModel")}
              {all.length === 0 ? (
                <Link href="/colors" className="font-medium text-primary hover:underline">
                  {t("ctlg.colorsCard.open")}
                </Link>
              ) : (
                <Button type="button" size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                  <Pencil /> {t("ctlg.model.edit")}
                </Button>
              )}
            </div>
          ) : visible.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("brand.colors.none")}</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2" data-testid="brand-colors">
              {visible.map((c) => (
                <li key={c.id} className="flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm" data-testid="catalog-color">
                  <span className="size-6 shrink-0 rounded-full border" style={{ background: c.hex ?? "#ccc" }} />
                  <span className="min-w-0 flex-1 break-words leading-tight">{c.name}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <FlexibleSpecSummary spec={style.productSpec??null} suppliers={style.supplierNames??[]}/>
      {!style.productSpec&&<ModelCosts key={JSON.stringify(style.costs ?? {}) + style.sizes.join()} style={style} />}
      <ModelMedia style={style} colors={colors} initial={media} driveConnected={driveConnected} storeName={storeName} />
      {!style.productSpec&&<ModelMatrix key={(style.unavailable ?? []).join() + style.sizes.join() + colors.length} style={style} colors={colors} />}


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
            <CardDescription>{t("ctlg.mock.tableHint")}</CardDescription>
          </CardHeader>
          <CardContent>
            <MockupStatusTable rows={mockupStatus.rows} hex={Object.fromEntries(colors.map((c) => [c.id, c.hex]))} />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
