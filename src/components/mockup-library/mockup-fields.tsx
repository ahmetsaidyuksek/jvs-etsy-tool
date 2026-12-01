"use client";

import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { MultiSelect, SingleSelect } from "@/components/profiles/multi-select";
import { optionsWith, type MockupOptionLists } from "@/lib/profile-media/options";
import { audienceList } from "@/lib/brand-catalog/types";
import { SHADES, colorNameError, type CatalogModelOption, type MockupColorDTO, type Shade } from "@/lib/mockup-library/types";

export type MockupFieldsValue = { colorId: string; garmentType: string; modelIds: string[]; genders: string[]; placements: string[]; views: string[]; viewNote: string };
export const EMPTY_FIELDS: MockupFieldsValue = { colorId: "", garmentType: "", modelIds: [], genders: [], placements: [], views: [], viewNote: "" };

/** Mockup formu secenekleri: Ayarlar listeleri + katalog modelleri (Urun ve Cinsiyet katalogdan gelir). */
export type MockupFormOptions = MockupOptionLists & { models?: CatalogModelOption[] };

/** Tum kontroller AYNI genislik/yukseklikte (tetik: outline dugme h-8, w-44). */
const CONTROL = "w-44";

/**
 * Bos mockup alanlari: Renk (tek, kutuphane renk listesi) · Tişört türü (tek) · Cinsiyet · Tasarım yeri · Görünüm (coklu) · Açıklama.
 * Yukleme satirinda, duzenleme penceresinde ve Drive ice aktarmada ayni bilesen kullanilir (ayni gorunum).
 * `onNewColor` verilirse "Yeni renk ekle" satir ici formu acilir; basariyla eklenen rengin kimligini donmelidir.
 */
export function MockupFields({
  value,
  onChange,
  colors,
  options,
  idPrefix,
  keep,
  placementExtra,
  onNewColor,
  disabled,
}: {
  value: MockupFieldsValue;
  onChange: (next: MockupFieldsValue) => void;
  colors: MockupColorDTO[];
  options: MockupFormOptions;
  idPrefix: string;
  /** Mevcut mockup duzenlenirken: listede artik olmayan degerler kaybolmasin */
  keep?: Partial<Pick<MockupFieldsValue, "garmentType" | "genders" | "placements" | "views">>;
  /** "Tasarım yeri" etiketinin yaninda ek (ör. "Kutulardan öner") */
  placementExtra?: ReactNode;
  onNewColor?: (name: string, shade: Shade) => Promise<string | null>;
  disabled?: boolean;
}) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newShade, setNewShade] = useState<Shade>("light");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const patch = (p: Partial<MockupFieldsValue>) => onChange({ ...value, ...p });
  const models = options.models ?? [];
  // Tum secenekler katalog modellerinden: secili modeller (yoksa tum modeller) -> Kime, Baski yerleri, Gorunumler
  const scope = value.modelIds.length ? models.filter((m) => value.modelIds.includes(m.id)) : models;
  const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
  const genderOptions = optionsWith(uniq(scope.flatMap((m) => audienceList(m.audience))), keep?.genders);
  const placementOptions = optionsWith(uniq(scope.flatMap((m) => m.printPlaces)), keep?.placements);
  const viewOptions = optionsWith(uniq(scope.flatMap((m) => m.mockupViews)), keep?.views);
  /** Model secimi: Tisort turu ilk modelin Tur'u olur (dosya adi ve eski profiller icin); cinsiyet bossa modellerin Kime'si. */
  function pickModels(ids: string[]) {
    const chosen = ids.map((id) => models.find((m) => m.id === id)).filter((m): m is CatalogModelOption => !!m);
    // Varsayilan: her modelin ana kitlesi (ilk deger; ek kitleler elle secilir)
    const kime = [...new Set(chosen.map((m) => audienceList(m.audience)[0]).filter((x): x is string => !!x))];
    patch({ modelIds: ids, garmentType: chosen[0]?.kind.trim() ?? "", ...(value.genders.length === 0 && kime.length ? { genders: kime } : {}) });
  }

  async function addColor() {
    const e = colorNameError(newName, t);
    if (e) return setErr(e);
    setBusy(true);
    const id = await onNewColor?.(newName.trim(), newShade);
    setBusy(false);
    if (id) {
      patch({ colorId: id });
      setAdding(false);
      setNewName("");
      setErr(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${idPrefix}-color`}>{t("mlib.fields.color")}</Label>
            {onNewColor && (
              <button type="button" className="text-xs text-primary hover:underline disabled:opacity-50" disabled={disabled} onClick={() => setAdding((a) => !a)} data-testid="new-color-toggle">
                {t("mlib.fields.addColorToggle")}
              </button>
            )}
          </div>
          <SingleSelect
            id={`${idPrefix}-color`}
            className={CONTROL}
            value={value.colorId}
            onChange={(v) => patch({ colorId: v })}
            placeholder={colors.length === 0 ? t("mlib.fields.addColorFirst") : t("mlib.fields.pickColor")}
            options={colors.map((c) => ({ value: c.id, label: `${c.name} (${t(`mlib.shade.${c.shade}`)})` }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-models`}>{t("mlib.fields.models")}</Label>
          <MultiSelect id={`${idPrefix}-models`} className={CONTROL} value={value.modelIds} onChange={pickModels} options={models.map((m) => m.id)} labels={Object.fromEntries(models.map((m) => [m.id, m.label]))} placeholder={models.length ? t("mlib.fields.pickModels") : t("mlib.fields.noModels")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-gender`}>{t("mlib.fields.gender")}</Label>
          <MultiSelect id={`${idPrefix}-gender`} className={CONTROL} value={value.genders} onChange={(v) => patch({ genders: v })} options={genderOptions} placeholder={genderOptions.length ? undefined : t("mlib.fields.fromModels")} />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${idPrefix}-placement`}>{t("mlib.fields.placement")}</Label>
            {placementExtra}
          </div>
          <MultiSelect id={`${idPrefix}-placement`} className={CONTROL} value={value.placements} onChange={(v) => patch({ placements: v })} options={placementOptions} placeholder={placementOptions.length ? undefined : t("mlib.fields.fromModels")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-view`}>{t("mlib.fields.view")}</Label>
          <MultiSelect id={`${idPrefix}-view`} className={CONTROL} value={value.views} onChange={(v) => patch({ views: v })} options={viewOptions} placeholder={viewOptions.length ? undefined : t("mlib.fields.fromModels")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-note`}>{t("mlib.fields.note")}</Label>
          <Input id={`${idPrefix}-note`} className={CONTROL} value={value.viewNote} maxLength={40} placeholder={t("mlib.fields.notePlaceholder")} onChange={(e) => patch({ viewNote: e.target.value })} />
        </div>
      </div>
      {adding && onNewColor && (
        <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-2" data-testid="new-color-form">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-newname`}>{t("mlib.fields.newColorName")}</Label>
            <Input id={`${idPrefix}-newname`} className={CONTROL} value={newName} maxLength={40} placeholder={t("mlib.fields.newColorPlaceholder")} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void addColor())} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-newshade`}>{t("mlib.fields.shade")}</Label>
            <SingleSelect id={`${idPrefix}-newshade`} className="w-28" value={newShade} onChange={(v) => setNewShade(v === "dark" ? "dark" : "light")} options={SHADES.map((s) => ({ value: s, label: t(`mlib.shade.${s}`) }))} />
          </div>
          <Button type="button" size="sm" onClick={() => void addColor()} disabled={busy || !newName.trim()}>
            <Plus /> {t("mlib.fields.add")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)} disabled={busy}>
            {t("mlib.fields.cancel")}
          </Button>
          {err && (
            <p className="w-full text-xs text-destructive" role="alert">
              {err}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
