"use client";

import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { TaxonomyPropertyOption } from "@/lib/etsy/options";
import type { ListingAttribute } from "@/lib/listing-types";
import { validateAttributeValue } from "@/lib/etsy/limits";
import { NONE, SimpleSelect } from "./form-parts";

export type AttributeLoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ok"; properties: TaxonomyPropertyOption[] }
  | { status: "error"; message: string };

/** Secili degerleri ListingAttribute'a cevirir; deger kalmadiysa null. */
function buildAttribute(prop: TaxonomyPropertyOption, valueIds: number[]): ListingAttribute | null {
  const picked = valueIds
    .map((id) => prop.values.find((v) => v.valueId === id))
    .filter((v): v is NonNullable<typeof v> => v != null);
  if (picked.length === 0) return null;
  return {
    propertyId: prop.propertyId,
    name: prop.name,
    valueIds: picked.map((v) => v.valueId),
    values: picked.map((v) => v.name),
    scaleId: picked[0].scaleId,
  };
}

export function AttributesEditor({
  taxonomyLabel,
  state,
  value,
  onChange,
  onReload,
  canLoad,
}: {
  taxonomyLabel: string | null;
  state: AttributeLoadState;
  value: ListingAttribute[];
  onChange: (next: ListingAttribute[]) => void;
  onReload: () => void;
  /** Etsy bagli ve bir kategori secili mi */
  canLoad: boolean;
}) {
  function setValues(prop: TaxonomyPropertyOption, valueIds: number[]) {
    const rest = value.filter((a) => a.propertyId !== prop.propertyId);
    const attr = buildAttribute(prop, valueIds);
    onChange(attr ? [...rest, attr] : rest);
  }
  const selectedIds = (propertyId: number) => value.find((a) => a.propertyId === propertyId)?.valueIds ?? [];

  const loaded = state.status === "ok" ? state.properties : null;
  const knownIds = new Set((loaded ?? []).map((p) => p.propertyId));
  // Yuklenen listede olmayan (ornegin kategori degisti / Etsy bagli degil) kayitli ozellikler
  const orphans = value.filter((a) => !knownIds.has(a.propertyId));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onReload} disabled={!canLoad || state.status === "loading"}>
          <RefreshCw className={state.status === "loading" ? "animate-spin" : undefined} />
          {state.status === "ok" ? "Yeniden yükle" : "Kategori özelliklerini yükle"}
        </Button>
        <span className="text-xs text-muted-foreground">
          {taxonomyLabel ? `Kategori: ${taxonomyLabel}` : "Önce bir kategori seçin."}
        </span>
      </div>
      {!canLoad && (
        <p className="text-xs text-muted-foreground">
          Özellik listesi Etsy&apos;den okunur; Etsy bağlı değilse yüklenemez. Kayıtlı özellikler aşağıda korunur.
        </p>
      )}
      {state.status === "error" && <p className="text-sm text-destructive">Özellikler alınamadı: {state.message}</p>}

      {loaded && loaded.length === 0 && (
        <p className="text-sm text-muted-foreground">Bu kategori için seçilebilir özellik yok (Beden ve Renk varyasyon olarak yönetilir).</p>
      )}

      {loaded && loaded.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {loaded.map((p) => {
            const ids = selectedIds(p.propertyId);
            // Etsy parantezli kategori degerlerini kabul etmez: secili degilse listelenmez, seciliyse kirmizi uyari verilir.
            const hidden = p.values.filter((v) => validateAttributeValue(v.name) != null && !ids.includes(v.valueId));
            const visibleValues = p.values.filter((v) => !hidden.includes(v));
            const selectedBad = p.values.filter((v) => ids.includes(v.valueId) && validateAttributeValue(v.name) != null);
            return (
              <div key={p.propertyId} className="space-y-1.5 rounded-lg border p-3">
                <Label>
                  {p.name}
                  {p.required && <span className="ml-1 text-destructive">*</span>}
                </Label>
                {p.values.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Bu özellik için hazır değer listesi yok.</p>
                ) : p.multivalued ? (
                  <div className="max-h-40 space-y-1 overflow-auto">
                    {visibleValues.map((v) => {
                      const checked = ids.includes(v.valueId);
                      const atMax = p.maxValues != null && ids.length >= p.maxValues && !checked;
                      return (
                        <label key={v.valueId} className="flex items-center gap-2 text-sm">
                          <Checkbox
                            checked={checked}
                            disabled={atMax}
                            onCheckedChange={(c) =>
                              setValues(p, c === true ? [...ids, v.valueId] : ids.filter((x) => x !== v.valueId))
                            }
                          />
                          {v.name}
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <SimpleSelect
                    value={ids[0] == null ? NONE : String(ids[0])}
                    onChange={(v) => setValues(p, v === NONE ? [] : [Number(v)])}
                    items={[{ value: NONE, label: "Seçilmedi" }, ...visibleValues.map((v) => ({ value: String(v.valueId), label: v.name }))]}
                  />
                )}
                {selectedBad.length > 0 && (
                  <p className="text-xs text-destructive">
                    {selectedBad.map((v) => validateAttributeValue(v.name)).join(" · ")} Başka bir değer seçin.
                  </p>
                )}
                {hidden.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {hidden.length} değer parantez içerdiği için Etsy tarafından kabul edilmez; listelenmedi.
                  </p>
                )}
                {p.maxValues != null && p.multivalued && (
                  <p className="text-xs text-muted-foreground">En fazla {p.maxValues} değer.</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {orphans.length > 0 && (
        <div className="space-y-1">
          <p className="text-sm font-medium">Kayıtlı özellikler</p>
          <ul className="space-y-1 text-sm">
            {orphans.map((a) => (
              <li key={a.propertyId} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5">
                <span>
                  <span className="font-medium">{a.name || `#${a.propertyId}`}:</span> {a.values.join(", ") || a.valueIds.join(", ")}
                </span>
                <Button type="button" variant="ghost" size="xs" onClick={() => onChange(value.filter((x) => x.propertyId !== a.propertyId))}>
                  Kaldır
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
