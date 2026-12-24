"use client";

import { useTrackedTransition as useTransition } from "@/lib/ux/pending";

import { useMemo, useState } from "react";
import { useRouter } from "@/lib/ux/router";
import { toast } from "sonner";
import { Check, Search } from "lucide-react";
import { createSubcategoryModelAction, updateModelAction } from "@/app/(dashboard)/catalog/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ListTable } from "@/components/ui/list-table";
import { SingleSelect } from "@/components/profiles/multi-select";
import { COLOR_ORDERS, SIZE_PRESETS, cleanSizes, cmToIn, inToCm, MAX_SIZE_LEN, sortColors, type ColorOrder, type SizePreset } from "@/lib/brand-catalog/model-core";
import type { SharedColorDTO } from "@/lib/brand-catalog/service";
import { AGE_GROUPS, GENDERS, KIND_SUGGESTIONS, type AgeGroup, type CatalogStyle } from "@/lib/brand-catalog/types";
import { Checkbox } from "@/components/ui/checkbox";
import { PLACE_ORDER, placesForModel, toPlacementRoles } from "@/lib/mockups/placements";
import type { DesignRole } from "@/lib/design-roles";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import { TaxonomyField } from "./taxonomy-field";
import { FlexibleSpecEditor, SupplierEditor } from "./flexible-spec-editor";
import { emptyFlexibleSpec, flexibleSpecSchema, isApparelCategory, type FlexibleSpec } from "@/lib/brand-catalog/product-spec";

type Mode = { kind: "create"; brandId: string | null; brandName: string; newBrandName?: string; categoryName?:string; subcategoryName?:string; catalogPlacement: { categoryId: string; subcategoryId: string } } | { kind: "edit"; model: CatalogStyle };
type Unit = "in" | "cm";
type Row = { width: string; length: string; sleeve: string; cost: string };
const DIMS = ["width", "length", "sleeve"] as const;

const fmt = (n: number | undefined) => (n === undefined || !Number.isFinite(n) ? "" : String(n));
const num = (s: string): number | null => {
  const v = Number(s.replace(",", "."));
  return s.trim() !== "" && Number.isFinite(v) && v >= 0 ? v : null;
};

/** Bedenler: tablo (her beden bir satir; yaz + Ekle, sirala, sil) + hazir setler. */
function SizeCards({ sizes, onChange }: { sizes: string[]; onChange: (s: string[]) => void }) {
  const t = useT();
  return (
    <ListTable
      value={sizes}
      onChange={(n) => onChange(cleanSizes(n))}
      maxLength={MAX_SIZE_LEN}
      placeholder={t("ctlg.sizes.addPh")}
      testId="size-cards"
      extra={
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">{t("ctlg.sizes.presets")}</span>
          {(Object.keys(SIZE_PRESETS) as SizePreset[]).map((p) => (
            <button key={p} type="button" className="rounded-md border px-2 py-0.5 hover:bg-muted" onClick={() => onChange(cleanSizes([...sizes, ...SIZE_PRESETS[p]]))} title={SIZE_PRESETS[p].join(" / ")}>
              + {t(`ctlg.sizes.preset.${p}`)}
            </button>
          ))}
          {sizes.length > 0 && (
            <button type="button" className="ml-auto rounded-md px-2 py-0.5 text-destructive hover:bg-destructive/10" onClick={() => onChange([])}>
              {t("ctlg.sizes.clear")}
            </button>
          )}
        </div>
      }
    />
  );
}

/** Ortak listeden renk secimi: checkbox'li kartlar, siralama (A-Z, once koyu/acik, liste), arama, toplu sec. */
export function ColorPickGrid({ colors, selected, onChange, order, onOrder }: { colors: SharedColorDTO[]; selected: ReadonlySet<string>; onChange: (s: Set<string>) => void; order: ColorOrder; onOrder: (o: ColorOrder) => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    return sortColors(colors, order).filter((c) => !query || c.name.toLowerCase().includes(query));
  }, [colors, order, q]);
  const set = (ids: string[], on: boolean) => {
    const n = new Set(selected);
    for (const id of ids) {
      if (on) n.add(id);
      else n.delete(id);
    }
    onChange(n);
  };
  if (colors.length === 0) return <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">{t("ctlg.pick.noShared")}</p>;
  return (
    <div className="space-y-2" data-testid="color-pick-grid">
      <div className="flex flex-wrap items-center gap-2">
        <SingleSelect className="w-44" value={order} onChange={(v) => onOrder(v as ColorOrder)} options={COLOR_ORDERS.map((o) => ({ value: o, label: t(`ctlg.order.${o}`) }))} />
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-8 w-40 pl-8" value={q} placeholder={t("brand.colors.search")} aria-label={t("brand.colors.search")} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="text-xs text-muted-foreground">{t("ctlg.pick.count", { on: selected.size, total: colors.length })}</span>
        <span className="ml-auto flex flex-wrap gap-1">
          <Button type="button" size="xs" variant="outline" onClick={() => set(shown.map((c) => c.id), true)}>
            {t("brand.colors.selectAll")}
          </Button>
          <Button type="button" size="xs" variant="outline" onClick={() => set(shown.filter((c) => c.shade === "dark").map((c) => c.id), true)}>
            {t("brand.colors.selectDark")}
          </Button>
          <Button type="button" size="xs" variant="outline" onClick={() => set(shown.filter((c) => c.shade === "light").map((c) => c.id), true)}>
            {t("brand.colors.selectLight")}
          </Button>
          <Button type="button" size="xs" variant="ghost" onClick={() => set(shown.map((c) => c.id), false)}>
            {t("brand.colors.selectNone")}
          </Button>
        </span>
      </div>
      <ul className="grid max-h-72 grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-1.5 overflow-y-auto pr-1">
        {shown.map((c) => {
          const on = selected.has(c.id);
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => set([c.id], !on)}
                className={cn("flex w-full items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-sm transition-colors", on ? "border-primary bg-primary/10" : "hover:bg-muted")}
                data-testid="pick-color"
              >
                <span className={cn("flex size-4 shrink-0 items-center justify-center rounded border", on ? "border-primary bg-primary text-primary-foreground" : "bg-background")}>{on && <Check className="size-3" />}</span>
                <span className="size-4 shrink-0 rounded-full border" style={{ background: c.hex ?? "#ccc" }} />
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Model ekleme / duzenleme penceresi: kod, ad, tur, kime, Etsy kategorisi, beden kartlari, (beden girilince) olcu tablosu
 * ve beden basina maliyet, ortak listeden renkler, kumas, kalip, ozellikler, bakim, not.
 */
export function ModelDialog({
  mode,
  open,
  onOpenChange,
  colors,
  categoryTaxonomyId,
}: {
  mode: Mode;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  colors: SharedColorDTO[];
  categoryTaxonomyId: number | null;
}) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const m = mode.kind === "edit" ? mode.model : null;
  const categoryName=mode.kind==="edit"?mode.model.category:mode.categoryName??"";
  const subcategoryName=mode.kind==="edit"?mode.model.subcategory??"":mode.subcategoryName??"";
  const [flexible,setFlexible]=useState(Boolean(m?.productSpec) || (!m && !isApparelCategory(categoryName)));
  const [spec,setSpec]=useState<FlexibleSpec>(m?.productSpec??emptyFlexibleSpec());
  const [supplierNames,setSupplierNames]=useState(m?.supplierNames??[]);
  const [code, setCode] = useState(m?.style ?? "");
  const [name, setName] = useState(m?.name ?? "");
  const [kind, setKind] = useState(m?.kind ?? "");
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(m?.ageGroup ?? (flexible?"unspecified":"adult"));
  const [audience, setAudience] = useState<string[]>(m ? m.audience : flexible?[]:["Male", "Female"]);
  const [printPlaces, setPrintPlaces] = useState<string[]>(m ? toPlacementRoles(m.printPlaces) : ["front", "back"]);
  const allowedPlaces = placesForModel(kind, name);
  const [mockupViews, setMockupViews] = useState<string[]>(m?.mockupViews ?? ["Model", "Flat lay"]);
  const [taxonomyId, setTaxonomyId] = useState<number | null>(m?.ownTaxonomyId ?? null);
  const [sizes, setSizes] = useState<string[]>(m?.sizes ?? []);
  const [unit, setUnit] = useState<Unit>("in");
  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries((m?.sizes ?? []).map((s) => [s, { width: fmt(m?.sizeChart[s]?.width), length: fmt(m?.sizeChart[s]?.length), sleeve: fmt(m?.sizeChart[s]?.sleeve), cost: fmt(m?.costs?.[s]) }])),
  );
  const [colorIds, setColorIds] = useState<Set<string>>(new Set(m?.colorIds ?? []));
  const [order, setOrder] = useState<ColorOrder>("alpha");
  const [fabric, setFabric] = useState(m?.fabric ?? "");
  const [fit, setFit] = useState(m?.fit ?? "");
  const [features, setFeatures] = useState(m?.features ?? "");
  const [care, setCare] = useState(m?.care ?? "");
  const [notes, setNotes] = useState(m?.notes ?? "");

  const row = (s: string): Row => rows[s] ?? { width: "", length: "", sleeve: "", cost: "" };
  const patchRow = (s: string, p: Partial<Row>) => setRows((r) => ({ ...r, [s]: { ...row(s), ...p } }));
  function switchUnit(u: Unit) {
    if (u === unit) return;
    const conv = (v: string) => {
      const n = num(v);
      return n === null ? v : String(u === "cm" ? inToCm(n) : cmToIn(n));
    };
    setRows((r) => Object.fromEntries(Object.entries(r).map(([k, x]) => [k, { ...x, width: conv(x.width), length: conv(x.length), sleeve: conv(x.sleeve) }])));
    setUnit(u);
  }
  function fillCost() {
    const first = sizes.map((s) => row(s).cost).find((c) => c.trim());
    if (!first) return;
    setRows((r) => Object.fromEntries(sizes.map((s) => [s, { ...(r[s] ?? { width: "", length: "", sleeve: "", cost: "" }), cost: (r[s]?.cost ?? "").trim() ? r[s]!.cost : first }])));
  }

  function submit() {
    if (pending) return;
    if (!name.trim()) return void toast.error(t("ctlg.model.nameRequired"));
    const toIn = (v: string) => {
      const n = num(v);
      return n === null ? null : unit === "cm" ? cmToIn(n) : n;
    };
    const sizeChart: CatalogStyle["sizeChart"] = {};
    const costs: Record<string, number> = {};
    for (const s of sizes) {
      const r = row(s);
      const w = toIn(r.width);
      const l = toIn(r.length);
      if (w !== null && l !== null) sizeChart[s] = { width: w, length: l, sleeve: toIn(r.sleeve) ?? 0 };
      const c = num(r.cost);
      if (c !== null) costs[s] = c;
    }
    const parsed=flexibleSpecSchema.safeParse({...spec,attributes:spec.attributes.filter(a=>a.name.trim()&&a.value.trim())});
    if(flexible&&!parsed.success)return void toast.error(t("ctlg.flex.invalid"));
    const input = { productSpec:flexible&&parsed.success?parsed.data:null, supplierNames, code, name, kind, ageGroup, audience, printPlaces: printPlaces.filter((p) => allowedPlaces.includes(p as DesignRole)), mockupViews, sizes, sizeChart, fabric, fit, features, care, notes, taxonomyId, costs, colorIds: [...colorIds] };
    start(async () => {
      const r = mode.kind === "create" ? await createSubcategoryModelAction(mode.catalogPlacement.categoryId, mode.catalogPlacement.subcategoryId, mode.brandId, input, mode.newBrandName) : await updateModelAction(mode.model.key, input);
      if (!r.ok) return void toast.error(r.error);
      toast.success(mode.kind === "create" ? t("ctlg.model.created", { name: name.trim() }) : t("ctlg.model.updated"));
      onOpenChange(false);
      if (mode.kind === "create" && typeof r.data === "string") router.push(`/catalog?style=${encodeURIComponent(r.data)}`);
      else router.refresh();
    });
  }

  const section = "space-y-2 rounded-xl border p-3";
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{mode.kind === "create" ? t("ctlg.model.addTitle", { brand: mode.brandName }) : t("ctlg.model.editTitle")}</DialogTitle>
          <DialogDescription>{t("ctlg.model.hint")}</DialogDescription>
        </DialogHeader>
        <datalist id="ctlg-kinds">
          {KIND_SUGGESTIONS.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>

        <div className="grid gap-3 sm:grid-cols-[9rem_1fr_1fr]">
          <div className="space-y-1.5">
            <Label htmlFor="m-code">{t("ctlg.model.code")}</Label>
            <Input id="m-code" value={code} maxLength={40} placeholder="1717" onChange={(e) => setCode(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-name">{t("ctlg.model.name")} *</Label>
            <Input id="m-name" value={name} maxLength={80} placeholder={t("ctlg.model.namePh")} onChange={(e) => setName(e.target.value)} autoFocus data-testid="model-name" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-kind">{t("ctlg.model.kind")}</Label>
            <Input id="m-kind" list="ctlg-kinds" value={kind} maxLength={60} placeholder={t("ctlg.model.kindPh")} onChange={(e) => setKind(e.target.value)} />
          </div>
        </div>

        <div className={section}><Label>{t("ctlg.flex.modelType")}</Label><div className="flex flex-wrap gap-2"><Button type="button" variant={!flexible?"default":"outline"} onClick={()=>{setFlexible(false);if(ageGroup==="unspecified")setAgeGroup("adult");if(!audience.length)setAudience(["Male","Female"]);}} disabled={Boolean(m?.productSpec)}>{t("ctlg.flex.apparel")}</Button><Button type="button" variant={flexible?"default":"outline"} onClick={()=>{setFlexible(true);if(!m){setAgeGroup("unspecified");setAudience([]);}}}>{t("ctlg.flex.flexible")}</Button></div><p className="text-xs text-muted-foreground">{t("ctlg.flex.modeHint")}</p></div>
        <SupplierEditor value={supplierNames} onChange={setSupplierNames}/>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className={section}>
            <Label>{t("ctlg.model.ageGroup")}</Label>
            <div className="inline-flex rounded-lg border p-0.5" role="group" data-testid="model-age-group">
              {AGE_GROUPS.filter(g=>flexible||g!=="unspecified").map((g) => (
                <button key={g} type="button" aria-pressed={ageGroup === g} onClick={() => setAgeGroup(g)} className={cn("rounded-md px-3 py-1 text-sm font-medium", ageGroup === g ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
                  {t(`ctlg.age.${g}`)}
                </button>
              ))}
            </div>
            <Label className="block pt-2">{t("ctlg.model.audience")}</Label>
            <div className="flex gap-4" data-testid="model-audience">
              {GENDERS.map((g) => (
                <label key={g} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={audience.includes(g)}
                    onCheckedChange={(v) => {
                      const next = v === true ? [...audience, g] : audience.filter((x) => x !== g);
                      // En az biri secili kalir (unisex = ikisi)
                      if (next.length || flexible) setAudience(GENDERS.filter((x) => next.includes(x)));
                    }}
                  />
                  {t(`ctlg.gender.${g}`)}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t("ctlg.model.genderHint")}</p>
          </div>
          <div className={section}>
            <Label>{t("ctlg.model.printPlaces")}</Label>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1" data-testid="model-print-places">
              {allowedPlaces.map((r) => (
                <label key={r} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={printPlaces.includes(r)} onCheckedChange={(v) => setPrintPlaces((x) => (v === true ? PLACE_ORDER.filter((p) => p === r || x.includes(p)) : x.filter((p) => p !== r)))} />
                  {t(`ctlg.place.${r}`)}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">{t("ctlg.model.placesHint")}</p>
          </div>
          <div className={section}>
            <Label>{t("ctlg.model.mockupViews")}</Label>
            <ListTable value={mockupViews} onChange={setMockupViews} max={12} maxLength={40} presets={MOCKUP_VIEW_PRESETS} testId="model-mockup-views" />
          </div>
        </div>

        <div className={section}>
          <Label>{t("ctlg.tax.title")}</Label>
          <TaxonomyField value={taxonomyId} fallback={categoryTaxonomyId} onChange={setTaxonomyId} />
        </div>

        {flexible ? <FlexibleSpecEditor spec={spec} onChange={setSpec} category={categoryName} subcategory={subcategoryName} kind={kind}/> : <div className={section}>
          <Label>{t("ctlg.model.sizes")}</Label>
          <SizeCards sizes={sizes} onChange={setSizes} />
          {sizes.length > 0 && (
            <div className="space-y-2 pt-1" data-testid="size-chart">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{t("ctlg.chart.title")}</span>
                <div className="inline-flex rounded-lg border p-0.5" role="group">
                  {(["in", "cm"] as const).map((u) => (
                    <button key={u} type="button" aria-pressed={unit === u} onClick={() => switchUnit(u)} className={cn("rounded-md px-2 py-0.5 text-xs font-medium", unit === u ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted")}>
                      {u === "in" ? t("brand.chart.unitIn") : t("brand.chart.unitCm")}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-muted-foreground">{t("ctlg.chart.hint")}</span>
                <Button type="button" size="xs" variant="outline" className="ml-auto" onClick={fillCost}>
                  {t("ctlg.chart.fillCost")}
                </Button>
              </div>
              <div className="overflow-x-auto rounded-lg border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1.5 text-left font-medium">{t("brand.chart.size")}</th>
                      {DIMS.map((d) => (
                        <th key={d} className="px-2 py-1.5 text-left font-medium">
                          {t(`brand.chart.${d}`)} ({unit})
                        </th>
                      ))}
                      <th className="px-2 py-1.5 text-left font-medium">{t("ctlg.chart.cost")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sizes.map((s) => (
                      <tr key={s} className="border-t">
                        <td className="px-2 py-1 font-medium">{s}</td>
                        {DIMS.map((d) => (
                          <td key={d} className="px-1 py-1">
                            <Input className="h-7 w-24" inputMode="decimal" value={row(s)[d]} onChange={(e) => patchRow(s, { [d]: e.target.value })} aria-label={`${s} ${t(`brand.chart.${d}`)}`} />
                          </td>
                        ))}
                        <td className="px-1 py-1">
                          <span className="inline-flex items-center gap-1">
                            <span className="text-muted-foreground">$</span>
                            <Input className="h-7 w-20" inputMode="decimal" value={row(s).cost} onChange={(e) => patchRow(s, { cost: e.target.value })} aria-label={`${s} ${t("ctlg.chart.cost")}`} />
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>}

        <div className={section}>
          <Label>{t("brand.colors.title")}</Label>
          <ColorPickGrid colors={colors} selected={colorIds} onChange={setColorIds} order={order} onOrder={setOrder} />
        </div>

        {!flexible&&<div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="m-fabric">{t("brand.fabric")}</Label>
            <Input id="m-fabric" value={fabric} maxLength={500} placeholder="6.1 oz, 100% ring spun cotton" onChange={(e) => setFabric(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-fit">{t("brand.fit")}</Label>
            <Input id="m-fit" value={fit} maxLength={120} placeholder="Relaxed Fit" onChange={(e) => setFit(e.target.value)} />
          </div>
        </div>}
        <div className="space-y-1.5">
          <Label htmlFor="m-features">{t("brand.features")}</Label>
          <Textarea id="m-features" rows={2} value={features} maxLength={2000} onChange={(e) => setFeatures(e.target.value)} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="m-care">{t("ctlg.model.care")}</Label>
            <Textarea id="m-care" rows={2} value={care} maxLength={500} placeholder="Machine wash cold inside out, tumble dry low." onChange={(e) => setCare(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="m-notes">{t("ctlg.model.notes")}</Label>
            <Textarea id="m-notes" rows={2} value={notes} maxLength={2000} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pending}>
            {t("st.drive.cancel")}
          </Button>
          <Button onClick={submit} busy={pending} disabled={pending || !name.trim()} data-testid="model-save">
            {mode.kind === "create" ? t("ctlg.model.create") : t("ctlg.model.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Hazir baski yerleri ve mockup gorunumleri (modelde secilir; mockup formunda yalnizca bunlar cikar). */
const MOCKUP_VIEW_PRESETS = ["Model", "Flat lay", "Hanging", "Folded", "Close-up", "Front", "Back"];

