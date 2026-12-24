"use client";

import Link from "@/components/ui/navigation-link";
import { useMemo, useState, type ReactNode } from "react";
import { ChevronRight, FolderOpen, Layers, Shirt, Tag } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { useValueLabel } from "@/lib/mockups/use-value-label";
import { mediaThumbUrl, PREVIEW_PX } from "@/lib/profile-media/client";
import type { LibraryMockupDTO, MockupColorDTO } from "@/lib/mockup-library/types";
import { cn } from "@/lib/utils";

/** Katalog agaci: Tur -> Marka -> Model (renkleriyle). */
export type BrowserTree = { id: string; name: string; brands: { id: string; name: string; models: { id: string; label: string; colorIds: string[] }[] }[] }[];
export type BrowserPath = { cat?: string; brand?: string; model?: string; color?: string; unlinked?: boolean };

type Facet = "placements" | "genders" | "ageGroup" | "angle" | "categories";
const FACETS: Facet[] = ["placements", "genders", "ageGroup", "angle", "categories"];
const valuesOf = (m: LibraryMockupDTO, f: Facet): string[] => (f === "ageGroup" ? (m.ageGroup ? [m.ageGroup] : []) : f === "angle" ? (m.angle ? [m.angle] : []) : m[f]);

function Thumbs({ items }: { items: LibraryMockupDTO[] }) {
  return (
    <div className="grid grid-cols-2 gap-1">
      {Array.from({ length: 4 }, (_, i) => {
        const m = items[i];
        return m && m.status === "uploaded" ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={m.id} src={mediaThumbUrl(m.id, PREVIEW_PX)} alt="" loading="lazy" className="aspect-square w-full rounded-md bg-muted object-contain" />
        ) : (
          <div key={i} className="aspect-square rounded-md bg-muted/50" />
        );
      })}
    </div>
  );
}

/** Basamak karti: baslik, alt bilgi, sayac; bos ise soluk (eksik oldugu gorunsun). */
function NavCard({ title, sub, count, empty, onOpen, children, testId }: { title: string; sub?: string; count: string; empty?: boolean; onOpen: () => void; children?: ReactNode; testId: string }) {
  return (
    <li>
      <button type="button" onClick={onOpen} data-testid={testId} className={cn("flex h-full w-full flex-col gap-2 rounded-xl border bg-card p-3 text-left transition-colors hover:border-primary/60 hover:bg-muted/40", empty && "border-dashed opacity-75")}>
        {children}
        <p className="line-clamp-2 font-medium break-words" title={title}>
          {title}
        </p>
        <div className="mt-auto flex items-center gap-2">
          {sub && <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{sub}</p>}
          <span className={cn("ml-auto shrink-0 rounded-full px-2 py-0.5 text-xs tabular-nums", empty ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary")}>{count}</span>
        </div>
      </button>
    </li>
  );
}

/**
 * Mockup sablonlari gezintisi: Tur -> Marka -> Model -> Renk -> mockup'lar. Her basamak ayri kart ekrani (yol cubuguyla
 * geri donulur; yer kaplamaz). Mockup'i olmayan basamaklar da gorunur (eksik belli olsun). Son basamakta tasarim yeri,
 * cinsiyet, yas, yon ve kategori cipleriyle suzulur.
 */
export function MockupBrowser({
  tree,
  colors,
  mockups,
  path,
  onPath,
  renderGrid,
}: {
  tree: BrowserTree;
  colors: MockupColorDTO[];
  mockups: LibraryMockupDTO[];
  path: BrowserPath;
  onPath: (p: BrowserPath) => void;
  renderGrid: (list: LibraryMockupDTO[]) => ReactNode;
}) {
  const t = useT();
  const label = useValueLabel();
  const [facets, setFacets] = useState<Partial<Record<Facet, string>>>({});
  const go = (p: BrowserPath) => {
    setFacets({});
    onPath(p);
  };
  const count = (n: number) => t("mlib.browse.count", { count: n });
  const byModel = useMemo(() => {
    const map = new Map<string, LibraryMockupDTO[]>();
    for (const m of mockups) for (const id of m.modelIds) map.set(id, [...(map.get(id) ?? []), m]);
    return map;
  }, [mockups]);
  const unlinked = mockups.filter((m) => m.modelIds.length === 0);
  const colorOf = (id: string) => colors.find((c) => c.id === id);

  // Tek tur varsa dogrudan markalar (gereksiz bir tiklama olmasin)
  const catId = path.cat ?? (tree.length === 1 ? tree[0].id : undefined);
  const cat = tree.find((c) => c.id === catId);
  const brand = cat?.brands.find((b) => b.id === path.brand);
  const model = brand?.models.find((m) => m.id === path.model);
  const color = path.color ? colorOf(path.color) : undefined;
  const modelsOf = (b: BrowserTree[number]["brands"][number]) => b.models.flatMap((m) => byModel.get(m.id) ?? []);
  const uniq = (list: LibraryMockupDTO[]) => [...new Map(list.map((m) => [m.id, m])).values()];

  const crumbs: { label: string; onClick?: () => void }[] = [{ label: t("mlib.browse.root"), onClick: () => go({}) }];
  if (path.unlinked) crumbs.push({ label: t("mlib.browse.unlinked") });
  if (cat && tree.length > 1) crumbs.push({ label: cat.name, onClick: () => go({ cat: cat.id }) });
  if (brand) crumbs.push({ label: brand.name, onClick: () => go({ cat: catId, brand: brand.id }) });
  if (model) crumbs.push({ label: model.label, onClick: () => go({ cat: catId, brand: brand?.id, model: model.id }) });
  if (color) crumbs.push({ label: color.name });
  crumbs[crumbs.length - 1].onClick = undefined;

  let body: ReactNode;
  if (path.unlinked || (model && color)) {
    // Son basamak: mockup'lar + cipler
    const base = path.unlinked ? unlinked : (byModel.get(model!.id) ?? []).filter((m) => m.colorId === color!.id);
    const shown = base.filter((m) => FACETS.every((f) => !facets[f] || valuesOf(m, f).includes(facets[f]!)));
    const facetLabel = (f: Facet, v: string) => (f === "ageGroup" ? t(`ctlg.age.${v as "adult"}`) : f === "angle" ? t(`ctlg.angle.${v}` as TranslationKey) : label(v));
    body = (
      <div className="space-y-3">
        {FACETS.map((f) => {
          const vals = [...new Set(base.flatMap((m) => valuesOf(m, f)))];
          if (vals.length < 2 && !facets[f]) return null;
          return (
            <div key={f} className="flex flex-wrap items-center gap-1.5" data-testid={`facet-${f}`}>
              <span className="w-28 shrink-0 text-xs text-muted-foreground">{t(`mlib.browse.facets.${f}`)}</span>
              {vals.map((v) => (
                <button key={v} type="button" aria-pressed={facets[f] === v} onClick={() => setFacets((x) => ({ ...x, [f]: x[f] === v ? undefined : v }))} className={cn("rounded-full border px-2.5 py-0.5 text-xs", facets[f] === v ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
                  {facetLabel(f, v)}
                </button>
              ))}
            </div>
          );
        })}
        {base.length === 0 ? <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("mlib.browse.noneHere")}</p> : shown.length === 0 ? <p className="text-sm text-muted-foreground">{t("mlib.client.noMatch")}</p> : renderGrid(shown)}
      </div>
    );
  } else if (model) {
    // Renkler: modelin renkleri; mockup'i olmayanlar soluk
    const list = byModel.get(model.id) ?? [];
    const ids = [...new Set([...model.colorIds, ...list.map((m) => m.colorId)])];
    const sorted = ids
      .map((id) => ({ id, c: colorOf(id), items: list.filter((m) => m.colorId === id) }))
      .filter((x) => x.c)
      .sort((a, b) => b.items.length - a.items.length || a.c!.name.localeCompare(b.c!.name));
    body = sorted.length === 0 ? (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground" data-testid="browse-no-colors">
        {t("mlib.browse.noColors")}
        <Link href={`/catalog?style=${encodeURIComponent(model.id)}`} className="font-medium text-primary hover:underline">
          {t("mlib.browse.openModel")}
        </Link>
      </div>
    ) : (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6" data-testid="browse-colors">
        {sorted.map(({ id, c, items }) => (
          <NavCard key={id} testId="browse-color" title={c!.name} count={count(items.length)} empty={items.length === 0} onOpen={() => go({ ...path, cat: catId, color: id })}>
            <div className="relative">
              <Thumbs items={items} />
              <span className="absolute right-1.5 bottom-1.5 size-6 rounded-full border-2 border-background shadow" style={{ background: c!.hex ?? "#ccc" }} />
            </div>
          </NavCard>
        ))}
      </ul>
    );
  } else if (brand) {
    body = brand.models.length === 0 ? (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t("mlib.browse.noModels")}</p>
    ) : (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" data-testid="browse-models">
        {brand.models.map((md) => {
          const items = byModel.get(md.id) ?? [];
          const covered = new Set(items.map((m) => m.colorId)).size;
          return (
            <NavCard key={md.id} testId="browse-model" title={md.label} sub={t("mlib.browse.colorCoverage", { done: covered, total: md.colorIds.length })} count={count(items.length)} empty={items.length === 0} onOpen={() => go({ cat: catId, brand: brand.id, model: md.id })}>
              <Thumbs items={items} />
            </NavCard>
          );
        })}
      </ul>
    );
  } else if (cat) {
    body = (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="browse-brands">
        {cat.brands.map((b) => {
          const items = uniq(modelsOf(b));
          return (
            <NavCard key={b.id} testId="browse-brand" title={b.name} sub={t("mlib.browse.modelCount", { count: b.models.length })} count={count(items.length)} empty={items.length === 0} onOpen={() => go({ cat: cat.id, brand: b.id })}>
              <div className="flex items-center gap-2 text-muted-foreground">
                <Shirt className="size-8" />
              </div>
            </NavCard>
          );
        })}
      </ul>
    );
  } else {
    body = (
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="browse-categories">
        {tree.map((c) => {
          const items = uniq(c.brands.flatMap(modelsOf));
          return (
            <NavCard key={c.id} testId="browse-category" title={c.name} sub={t("mlib.browse.brandCount", { count: c.brands.length })} count={count(items.length)} empty={items.length === 0} onOpen={() => go({ cat: c.id })}>
              <Layers className="size-8 text-muted-foreground" />
            </NavCard>
          );
        })}
      </ul>
    );
  }

  return (
    <div className="space-y-3" data-testid="mockup-browser">
      <nav className="flex flex-wrap items-center gap-1 text-sm" aria-label={t("mlib.browse.path")}>
        {crumbs.map((c, i) => (
          <span key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="size-3.5 text-muted-foreground" />}
            {c.onClick ? (
              <button type="button" className="text-primary hover:underline" onClick={c.onClick}>
                {c.label}
              </button>
            ) : (
              <span className="font-medium">{c.label}</span>
            )}
          </span>
        ))}
      </nav>
      {body}
      {!catId && !path.unlinked && unlinked.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          <NavCard testId="browse-unlinked" title={t("mlib.browse.unlinked")} sub={t("mlib.browse.unlinkedHint")} count={count(unlinked.length)} onOpen={() => go({ unlinked: true })}>
            <FolderOpen className="size-8 text-muted-foreground" />
          </NavCard>
        </ul>
      )}
      {catId && !brand && !path.unlinked && unlinked.length > 0 && (
        <button type="button" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline" onClick={() => go({ unlinked: true })}>
          <Tag className="size-3.5" /> {t("mlib.browse.unlinked")} ({unlinked.length})
        </button>
      )}
    </div>
  );
}
