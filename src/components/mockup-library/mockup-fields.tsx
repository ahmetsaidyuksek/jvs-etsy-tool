"use client";

import { useBusyState } from "@/lib/ux/pending";

import { useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { MultiSelect, SingleSelect } from "@/components/profiles/multi-select";
import { optionsWith, type MockupOptionLists } from "@/lib/profile-media/options";
import { ANGLES, valueLabelKey } from "@/lib/mockups/placements";
import { toast } from "sonner";
import { addMockupOptionAction } from "@/app/(dashboard)/mockup-templates/actions";
import type { TranslationKey } from "@/lib/i18n/types";
import { MOCKUP_AGE_GROUPS, SHADES, colorNameError, type CatalogModelOption, type MockupColorDTO, type Shade } from "@/lib/mockup-library/types";

export type MockupFieldsValue = { colorId: string; garmentType: string; modelIds: string[]; ageGroup: string; angle: string; categories: string[]; themes: string[]; genders: string[]; placements: string[]; views: string[]; viewNote: string };
export const EMPTY_FIELDS: MockupFieldsValue = { colorId: "", garmentType: "", modelIds: [], ageGroup: "", angle: "", categories: [], themes: [], genders: [], placements: [], views: [], viewNote: "" };

/** Mockup formu secenekleri: Ayarlar listeleri + katalog modelleri (Urun ve Cinsiyet katalogdan gelir). */
export type MockupFormOptions = MockupOptionLists & { models?: CatalogModelOption[]; /** Tema onerisi: magaza bolum adlari */ sectionNames?: string[] };

/** Tum kontroller AYNI genislik/yukseklikte (tetik: outline dugme h-8, w-44). */
const CONTROL = "w-44";

/**
 * Bos mockup alanlari: Renk (tek, kutuphane renk listesi) · Tişört türü (tek) · Cinsiyet · Tasarım yeri · Görünüm (coklu) · Açıklama.
 * Yukleme satirinda, duzenleme penceresinde ve Drive ice aktarmada ayni bilesen kullanilir (ayni gorunum).
 * `onNewColor` verilirse "Add new color" satir ici formu acilir; basariyla eklenen rengin kimligini donmelidir.
 */
/** Coklu secim + listeye yeni deger ekleme (Ayarlar listesine kaydedilir, yeni deger secilir). */
function OptionPick({ id, label, kind, value, onChange, base, onAdded }: { id: string; label: string; kind: "categories" | "themes"; value: string[]; onChange: (v: string[]) => void; base: string[]; onAdded: (list: string[]) => void }) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useBusyState(false);
  async function add() {
    const v = draft.trim();
    if (!v) return;
    setBusy(true);
    const r = await addMockupOptionAction(kind, v);
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    onAdded(r.data);
    const hit = r.data.find((x) => x.toLocaleLowerCase("tr") === v.toLocaleLowerCase("tr")) ?? v;
    if (!value.includes(hit)) onChange([...value, hit]);
    setDraft("");
    setAdding(false);
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <button type="button" className="text-xs text-primary hover:underline" onClick={() => setAdding((a) => !a)}>
          {t("ctlg.mock.addNew")}
        </button>
      </div>
      {adding ? (
        <div className="flex w-44 gap-1">
          <Input className="h-8" autoFocus value={draft} maxLength={40} placeholder={t("ctlg.mock.newPh")} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void add())} />
          <Button type="button" size="icon-sm" variant="outline" disabled={busy || !draft.trim()} onClick={() => void add()} aria-label={t("mlib.fields.add")}>
            <Plus />
          </Button>
        </div>
      ) : (
        <MultiSelect id={id} className={CONTROL} value={value} onChange={onChange} options={base} />
      )}
    </div>
  );
}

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
  keep?: Partial<Pick<MockupFieldsValue, "garmentType" | "genders" | "placements" | "views" | "categories" | "themes">>;
  /** "Design placement" etiketinin yaninda ek (ör. "Suggest from boxes") */
  placementExtra?: ReactNode;
  onNewColor?: (name: string, shade: Shade) => Promise<string | null>;
  disabled?: boolean;
}) {
  const t = useT();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newShade, setNewShade] = useState<Shade>("light");
  const [busy, setBusy] = useBusyState(false);
  const [err, setErr] = useState<string | null>(null);
  const patch = (p: Partial<MockupFieldsValue>) => onChange({ ...value, ...p });
  /** Kayitli deger (rol, cinsiyet) -> ekran dili */
  const label = (v: string) => {
    const k = valueLabelKey(v);
    return k ? t(k as TranslationKey) : v;
  };
  const models = options.models ?? [];
  // Kategori / tema listeleri: formdan eklenenler hemen gorunsun diye yerel kopya
  const [lists, setLists] = useState({ categories: options.categories ?? [], themes: options.themes ?? [] });
  const locked = models.length > 0 && value.modelIds.length === 0;
  // Tum secenekler katalog modellerinden: secili modeller (yoksa tum modeller) -> Kime, Baski yerleri, Gorunumler
  const scope = value.modelIds.length ? models.filter((m) => value.modelIds.includes(m.id)) : models;
  const uniq = (xs: string[]) => [...new Set(xs.map((x) => x.trim()).filter(Boolean))];
  // Secili modellerin cinsiyetleri (kadin modeli -> yalnizca Female); model yoksa ikisi
  const genderOptions = optionsWith(value.modelIds.length ? uniq(scope.flatMap((m) => m.audience)) : ["Male", "Female"], keep?.genders);
  // Renk: secili modellerin renkleri (model yoksa tum liste); secili renk listede kalir
  const modelColorIds = value.modelIds.length ? new Set(scope.flatMap((m) => m.colorIds)) : null;
  const colorChoices = modelColorIds ? colors.filter((c) => modelColorIds.has(c.id) || c.id === value.colorId) : colors;
  const ageOptions = (value.modelIds.length ? MOCKUP_AGE_GROUPS.filter((a) => scope.some((m) => m.ageGroup === a)) : [...MOCKUP_AGE_GROUPS]) as string[];
  const placementOptions = optionsWith(uniq(scope.flatMap((m) => m.printPlaces)), keep?.placements);
  const viewOptions = optionsWith(uniq(scope.flatMap((m) => m.mockupViews)), keep?.views);
  /** Model secimi: Tisort turu ilk modelin Tur'u olur (dosya adi ve eski profiller icin); cinsiyet bossa modellerin Kime'si. */
  function pickModels(ids: string[]) {
    const chosen = ids.map((id) => models.find((m) => m.id === id)).filter((m): m is CatalogModelOption => !!m);
    // Yas: modellerin tek yas grubu varsa o; cinsiyet: modellerde olmayanlar dusur, tek secenek varsa o secilir
    const ages = [...new Set(chosen.map((m) => m.ageGroup))];
    const allowed = [...new Set(chosen.flatMap((m) => m.audience))];
    const genders = chosen.length ? (allowed.length === 1 ? allowed : value.genders.filter((g) => allowed.includes(g))) : value.genders;
    const colorOk = !chosen.length || !value.colorId || chosen.some((m) => m.colorIds.includes(value.colorId));
    patch({ modelIds: ids, garmentType: chosen[0]?.kind.trim() ?? "", ageGroup: ages.length === 1 ? ages[0] : ages.includes(value.ageGroup) ? value.ageGroup : "", genders, ...(colorOk ? {} : { colorId: "" }) });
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
          <Label htmlFor={`${idPrefix}-models`}>{t("mlib.fields.models")}</Label>
          <SingleSelect id={`${idPrefix}-models`} className={CONTROL} value={value.modelIds[0] ?? ""} onChange={(v) => pickModels(v ? [v] : [])} options={models.map((m) => ({ value: m.id, label: m.label }))} placeholder={models.length ? t("mlib.fields.pickModels") : t("mlib.fields.noModels")} />
        </div>
        {/* Once model: renk, yas, cinsiyet, yer, yon ve gorunum modelden gelir */}
        <fieldset disabled={locked} className="contents">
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
            placeholder={colorChoices.length === 0 ? t("mlib.fields.addColorFirst") : t("mlib.fields.pickColor")}
            options={colorChoices.map((c) => ({ value: c.id, label: `${c.name} (${t(`mlib.shade.${c.shade}`)})` }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-age`}>{t("ctlg.model.ageGroup")}</Label>
          <SingleSelect id={`${idPrefix}-age`} className={CONTROL} value={value.ageGroup} onChange={(v) => patch({ ageGroup: v })} options={ageOptions.map((a) => ({ value: a, label: t(`ctlg.age.${a as "adult" | "youth" | "baby"}`) }))} placeholder="—" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-gender`}>{t("mlib.fields.gender")}</Label>
          <MultiSelect id={`${idPrefix}-gender`} className={CONTROL} value={value.genders} onChange={(v) => patch({ genders: v })} options={genderOptions} labels={Object.fromEntries(genderOptions.map((g) => [g, label(g)]))} />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`${idPrefix}-placement`}>{t("mlib.fields.placement")}</Label>
            {placementExtra}
          </div>
          <MultiSelect id={`${idPrefix}-placement`} className={CONTROL} value={value.placements} onChange={(v) => patch({ placements: v })} options={placementOptions} labels={Object.fromEntries(placementOptions.map((p) => [p, label(p)]))} placeholder={placementOptions.length ? undefined : t("mlib.fields.fromModels")} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-angle`}>{t("ctlg.model.angleLabel")}</Label>
          <SingleSelect id={`${idPrefix}-angle`} className={CONTROL} value={value.angle} onChange={(v) => patch({ angle: v })} options={ANGLES.map((a) => ({ value: a, label: t(`ctlg.angle.${a}`) }))} placeholder="—" />
        </div>
        <OptionPick id={`${idPrefix}-category`} label={t("ctlg.mock.category")} kind="categories" value={value.categories} onChange={(v) => patch({ categories: v })} base={optionsWith(lists.categories, keep?.categories)} onAdded={(l) => setLists((x) => ({ ...x, categories: l }))} />
        <OptionPick id={`${idPrefix}-theme`} label={t("ctlg.mock.theme")} kind="themes" value={value.themes} onChange={(v) => patch({ themes: v })} base={optionsWith([...new Set([...lists.themes, ...(options.sectionNames ?? [])])], keep?.themes)} onAdded={(l) => setLists((x) => ({ ...x, themes: l }))} />
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-view`}>{t("mlib.fields.view")}</Label>
          <MultiSelect id={`${idPrefix}-view`} className={CONTROL} value={value.views} onChange={(v) => patch({ views: v })} options={viewOptions} placeholder={viewOptions.length ? undefined : t("mlib.fields.fromModels")} />
        </div>
        </fieldset>
      </div>
      {locked && <p className="text-xs text-muted-foreground" data-testid="pick-model-first">{t("ctlg.model.pickModelFirst")}</p>}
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
          <Button type="button" size="sm" onClick={() => void addColor()} busy={busy} disabled={busy || !newName.trim()}>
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
