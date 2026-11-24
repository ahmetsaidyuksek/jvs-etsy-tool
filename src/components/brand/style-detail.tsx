"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { ArrowLeft, Check, Images, Boxes, Shirt, TriangleAlert } from "lucide-react";
import { addColorsToLibraryAction, addToStockAction, createProfileFromStyleAction } from "@/app/(dashboard)/katalog/markalar/actions";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { compareColors, formatCm, formatInches, normalizeColorName } from "@/lib/brand-catalog/catalog";
import type { CatalogStyle } from "@/lib/brand-catalog/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { ColorSwatch } from "./color-swatch";

type ShadeFilter = "all" | "dark" | "light";
type Unit = "in" | "cm";

export function StyleDetail({ style, library }: { style: CatalogStyle; library: { name: string; shade: "light" | "dark" }[] }) {
  const t = useT();
  const router = useRouter();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState<ShadeFilter>("all");
  const [query, setQuery] = useState("");
  const [unit, setUnit] = useState<Unit>("in");
  const [pending, start] = useTransition();

  const visible = useMemo(() => {
    const q = normalizeColorName(query);
    return style.colors.filter((c) => (filter === "all" || c.shade === filter) && (!q || normalizeColorName(c.name).includes(q)));
  }, [style, filter, query]);
  const names = useMemo(() => style.colors.filter((c) => selected.has(c.name)).map((c) => c.name), [style, selected]);
  const fit = useMemo(() => compareColors(style, library.map((l) => l.name)), [style, library]);

  const toggle = (name: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  const pick = (shade: ShadeFilter | "none") => setSelected(shade === "none" ? new Set() : new Set(style.colors.filter((c) => shade === "all" || c.shade === shade).map((c) => c.name)));

  function addMockups() {
    start(async () => {
      const r = await addColorsToLibraryAction(style.key, names);
      if (!r.ok) return void toast.error(r.error);
      toast.success(t("brand.actions.addMockupsDone", { added: r.data.added, skipped: r.data.skipped }));
      router.refresh();
    });
  }
  function addStock() {
    start(async () => {
      const r = await addToStockAction(style.key, names);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`${r.data.productCreated ? `${t("brand.actions.addStockCreated")} ` : ""}${t("brand.actions.addStockDone", { product: r.data.productName, added: r.data.added, skipped: r.data.skipped })}`);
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
        <Link href="/katalog/markalar" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "-ml-2")}>
          <ArrowLeft className="size-4" />
          {t("brand.back")}
        </Link>
        <h1 className="text-xl font-semibold tracking-tight">
          {style.brand} {style.style} <span className="font-normal text-muted-foreground">· {style.name}</span>
        </h1>
        <dl className="grid max-w-4xl gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-muted-foreground">{t("brand.fabric")}</dt>
          <dd>{style.fabric}</dd>
          <dt className="text-muted-foreground">{t("brand.fit")}</dt>
          <dd>{style.fit}</dd>
          <dt className="text-muted-foreground">{t("brand.features")}</dt>
          <dd>{style.features}</dd>
          <dt className="text-muted-foreground">{t("brand.sizesLabel")}</dt>
          <dd>{style.sizes.join(", ")}</dd>
        </dl>
        <p className="max-w-3xl text-xs text-muted-foreground">{t("brand.hexNote")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {t("brand.colors.title")} <span className="text-sm font-normal text-muted-foreground">({style.colors.length})</span>
          </CardTitle>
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
            <span className="ml-auto text-sm text-muted-foreground" data-testid="brand-selected">
              {t("brand.colors.selected", { count: names.length })}
            </span>
          </div>
        </CardHeader>
        <CardContent>
          {visible.length === 0 ? (
            <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("brand.colors.none")}</p>
          ) : (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2" data-testid="brand-colors">
              {visible.map((c) => {
                const on = selected.has(c.name);
                return (
                  <li key={c.name}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(c.name)}
                      title={t("brand.colors.hexApprox", { hex: c.hex })}
                      className={cn("flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted", on && "border-primary bg-primary/10")}
                    >
                      <span className="inline-block size-6 shrink-0 rounded-full border border-black/20 dark:border-white/30" style={{ backgroundColor: c.hex }} aria-hidden />
                      <span className="min-w-0 flex-1 break-words leading-tight">{c.name}</span>
                      {c.borderline && <TriangleAlert className="size-3.5 shrink-0 text-amber-600" aria-label={t("brand.colors.borderline")} />}
                      <Badge variant="outline" className="shrink-0">
                        {c.shade === "dark" ? t("brand.colors.dark") : t("brand.colors.light")}
                      </Badge>
                      {on && <Check className="size-4 shrink-0 text-primary" />}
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
        <CardContent className="grid gap-4 md:grid-cols-3">
          <div className="space-y-2">
            <Button type="button" disabled={noneSelected || pending} onClick={addMockups} data-testid="brand-add-mockups">
              <Images className="size-4" />
              {pending ? t("brand.actions.working") : t("brand.actions.addMockups")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("brand.actions.addMockupsHint")}</p>
          </div>
          <div className="space-y-2">
            <Button type="button" variant="outline" disabled={noneSelected || pending} onClick={addStock} data-testid="brand-add-stock">
              <Boxes className="size-4" />
              {t("brand.actions.addStock")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("brand.actions.addStockHint")}</p>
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

      <Card data-testid="brand-fit">
        <CardHeader>
          <CardTitle>{t("brand.fitCheck.title")}</CardTitle>
          <CardDescription>
            {t("brand.fitCheck.hint")} {t("brand.fitCheck.matched", { matched: fit.matched, total: style.colors.length })}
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
                      <span className="inline-block size-3 rounded-full border border-black/20 dark:border-white/30" style={{ backgroundColor: c.hex }} aria-hidden />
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
