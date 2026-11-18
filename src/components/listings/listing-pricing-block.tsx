"use client";

// "Fiyat neye gore degissin" blogu: ilan formunda beden x renk fiyatlari ve kombinasyon ac/kapat.
// Saf arayuz: props girer, onChange cikar; sunucu cagrisi yok.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SimpleSelect } from "@/components/profiles/form-parts";
import {
  NO_ENABLED_COMBINATION_MESSAGE,
  PRICE_VARY_LABELS,
  PRICE_VARY_ON,
  type PriceMatrixEntry,
  type PriceVaryOn,
} from "@/lib/listing-types";
import { ListingPriceTable } from "./listing-price-table";
import {
  applyMode,
  deriveAxes,
  enabledCounts,
  fullMatrix,
  isConsistent,
  type AxisVariation,
  type ListingPricingValue,
} from "./listing-pricing-state";

export type ListingPricingBlockProps = {
  /** Formdaki varyasyon satirlari (ozellik adi, deger, aktif, deger fiyati) */
  variations: AxisVariation[];
  value: ListingPricingValue;
  onChange: (next: ListingPricingValue) => void;
  /** Ilan fiyati (sent); yeni kombinasyonlara baslangic fiyati icin son care */
  basePriceCents: number | null;
  disabled?: boolean;
  /** Ilan bir profile bagli mi ve fiyat grubu henuz kilitli degil mi (bilgi notu icin) */
  willDetachFromProfile?: boolean;
  /** Dogrulama hatasi (zod/form) */
  error?: string;
};

const MODE_ITEMS = PRICE_VARY_ON.map((m) => ({ value: m, label: PRICE_VARY_LABELS[m] }));

export function ListingPricingBlock({
  variations,
  value,
  onChange,
  basePriceCents,
  disabled,
  willDetachFromProfile,
  error,
}: ListingPricingBlockProps) {
  const axes = useMemo(() => deriveAxes(variations), [variations]);
  const fallback = basePriceCents ?? 2000;
  const matrix = useMemo(
    () => (axes ? fullMatrix(axes, value.matrix, value.mode, fallback) : []),
    [axes, value.matrix, value.mode, fallback],
  );

  // Kararli geri cagrilar icin en guncel durum
  const latest = useRef({ value, matrix, onChange });
  useEffect(() => {
    latest.current = { value, matrix, onChange };
  });
  const commitMatrix = useCallback((next: PriceMatrixEntry[]) => {
    const l = latest.current;
    l.onChange({ ...l.value, matrix: next, touched: true });
  }, []);
  const edit = useCallback((fn: (m: PriceMatrixEntry[]) => PriceMatrixEntry[]) => commitMatrix(fn(latest.current.matrix)), [commitMatrix]);

  const [notice, setNotice] = useState<{ text: string; undo: ListingPricingValue } | null>(null);

  if (!axes) return null;

  const mode = value.mode;
  const consistent = isConsistent(mode, matrix);
  const counts = enabledCounts(variations, { ...value, matrix }, fallback);
  const noneEnabled = counts !== null && counts.enabled === 0;

  function switchMode(next: PriceVaryOn) {
    if (next === mode) return;
    const prevValue = latest.current.value;
    const res = applyMode(next, matrix);
    onChange({ mode: next, matrix: res.matrix, touched: true });
    setNotice(
      res.changed
        ? {
            text: `Fiyatlar bu kipe göre birleştirildi (her ${next === "none" ? "kombinasyon" : next === "size" ? "beden" : "renk"} için en sık görülen fiyat alındı, eşitlikte en yükseği).`,
            undo: { ...prevValue, matrix },
          }
        : null,
    );
  }

  function mergeToMode() {
    const res = applyMode(mode, matrix);
    onChange({ mode, matrix: res.matrix, touched: true });
    setNotice({ text: "Fiyatlar bu kipe göre birleştirildi.", undo: { ...value, matrix } });
  }

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="price-vary-on">Fiyat neye göre değişsin</Label>
        <div className="max-w-xs">
          <SimpleSelect id="price-vary-on" value={mode} onChange={(v) => switchMode(v as PriceVaryOn)} items={MODE_ITEMS} />
        </div>
        <p className="text-xs text-muted-foreground">
          Fiyat girişleri her beden × renk kombinasyonuna yazılır; seçtiğiniz kip hangi kombinasyonların aynı fiyatı
          paylaşacağını belirler (Etsy&apos;deki &quot;Prices vary for each…&quot; ayarı).
        </p>
      </div>

      {notice && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-sm">
          <span className="min-w-0 flex-1">{notice.text}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              onChange(notice.undo);
              setNotice(null);
            }}
          >
            <Undo2 /> Geri al
          </Button>
        </div>
      )}

      {!consistent && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-sm text-destructive">
          <span className="min-w-0 flex-1">
            Mevcut fiyatlar &quot;{PRICE_VARY_LABELS[mode]}&quot; kipiyle tutarsız; bu hâliyle Etsy&apos;ye gönderilemez.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={mergeToMode}>
            Kipe göre birleştir
          </Button>
        </div>
      )}

      <div className="space-y-2">
        <p className="text-sm font-medium">Fiyat tablosu</p>
        <ListingPriceTable axes={axes} mode={mode} matrix={matrix} edit={edit} />
        {noneEnabled && (axes.sizes.every((s) => axes.offSizes.has(s)) || axes.colors.every((c) => axes.offColors.has(c))) && (
          <p role="alert" className="text-xs text-destructive">
            {NO_ENABLED_COMBINATION_MESSAGE}
          </p>
        )}
      </div>

      {error && <p className="text-xs text-destructive">{error}</p>}
      {willDetachFromProfile && (
        <p className="rounded-lg border bg-muted/40 p-2.5 text-xs text-muted-foreground" data-testid="pricing-lock-notice">
          Burada fiyat ya da kombinasyon değiştirirsen ilan profilden kopar; profil fiyat değişiklikleri bu ilana
          uygulanmaz (&apos;Profile geri bağla&apos; ile geri alınır).
        </p>
      )}
    </fieldset>
  );
}
