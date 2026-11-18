"use client";

// "Fiyat neye gore degissin" blogu: ilan formunda beden x renk fiyatlari ve kombinasyon ac/kapat.
// Saf arayuz: props girer, onChange cikar; sunucu cagrisi yok.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ComboToggleGrid } from "@/components/profiles/combo-toggle-grid";
import { SimpleSelect } from "@/components/profiles/form-parts";
import { centsOf, dollars } from "@/components/profiles/money";
import type { CellMap, PricingColorRow, PricingSizeRow } from "@/components/profiles/pricing-state";
import { validatePriceCents } from "@/lib/etsy/limits";
import {
  NO_ENABLED_COMBINATION_MESSAGE,
  PRICE_VARY_LABELS,
  PRICE_VARY_ON,
  type PriceMatrixEntry,
  type PriceVaryOn,
} from "@/lib/listing-types";
import { cn } from "@/lib/utils";
import {
  allPrice,
  applyMode,
  colorPrice,
  deriveAxes,
  enabledCounts,
  fullMatrix,
  isConsistent,
  scopeFromValue,
  scopeToValue,
  setAll,
  setCell,
  setColor,
  setScope,
  setSizes,
  sizePrice,
  sizeRuns,
  sizesPrice,
  type AxisVariation,
  type FillScope,
  type ListingPricingValue,
  type PricingAxes,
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

/** Dolar metin kutusu; yazarken gecerliyse commit eder, odak disinda kayitli degeri gosterir. null = karisik. */
const PriceInput = memo(function PriceInput({
  cents,
  placeholder = "0.00",
  label,
  onCommit,
  className,
}: {
  cents: number | null;
  placeholder?: string;
  label: string;
  onCommit: (cents: number) => void;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (cents == null ? "" : dollars(cents));
  const parsed = draft === null ? cents : centsOf(draft);
  const invalid = draft !== null ? draft.trim() !== "" && (parsed == null || validatePriceCents(parsed) != null) : cents != null && validatePriceCents(cents) != null;
  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-xs text-muted-foreground">$</span>
      <Input
        aria-label={label}
        title={label}
        inputMode="decimal"
        className="h-8 pl-5 text-xs"
        placeholder={placeholder}
        value={shown}
        aria-invalid={invalid ? true : undefined}
        onFocus={() => setDraft(cents == null ? "" : dollars(cents))}
        onBlur={() => setDraft(null)}
        onChange={(e) => {
          setDraft(e.target.value);
          const c = centsOf(e.target.value);
          if (c != null) onCommit(c);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
      />
    </div>
  );
});

const MixedPlaceholder = "karışık";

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

      <ModeInputs axes={axes} mode={mode} matrix={matrix} edit={edit} />

      <div className="space-y-2">
        <p className="text-sm font-medium">Kombinasyonlar</p>
        <TogglePart axes={axes} matrix={matrix} edit={edit} />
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

// --- Kipe gore girisler ---------------------------------------------------------------------

function ModeInputs({
  axes,
  mode,
  matrix,
  edit,
}: {
  axes: PricingAxes;
  mode: PriceVaryOn;
  matrix: PriceMatrixEntry[];
  edit: (fn: (m: PriceMatrixEntry[]) => PriceMatrixEntry[]) => void;
}) {
  if (mode === "none") {
    return (
      <div className="space-y-1.5">
        <Label>Fiyat (tüm kombinasyonlar)</Label>
        <PriceInput className="w-32" label="Tüm kombinasyonlar fiyatı" cents={allPrice(matrix)} placeholder={MixedPlaceholder} onCommit={(c) => edit((m) => setAll(m, c))} />
      </div>
    );
  }
  if (mode === "size") return <SizeInputs axes={axes} matrix={matrix} edit={edit} />;
  if (mode === "color") {
    return (
      <div className="space-y-2">
        <Label>{axes.colorName} fiyatları</Label>
        <div className="grid gap-2 sm:grid-cols-2">
          {axes.colors.map((c) => (
            <div key={c} className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5">
              <span className="min-w-0 truncate text-sm">{c}</span>
              <PriceInput className="w-28 shrink-0" label={`${c} fiyatı`} cents={colorPrice(matrix, c)} placeholder={MixedPlaceholder} onCommit={(p) => edit((m) => setColor(m, c, p))} />
            </div>
          ))}
        </div>
      </div>
    );
  }
  return <BothInputs axes={axes} matrix={matrix} edit={edit} />;
}

function SizeInputs({
  axes,
  matrix,
  edit,
}: {
  axes: PricingAxes;
  matrix: PriceMatrixEntry[];
  edit: (fn: (m: PriceMatrixEntry[]) => PriceMatrixEntry[]) => void;
}) {
  const runs = useMemo(() => sizeRuns(axes.sizes), [axes.sizes]);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="space-y-2">
      <Label>{axes.sizeName} fiyatları</Label>
      <div className="divide-y rounded-xl border">
        {runs.map((run) => {
          if (!run.group) {
            return run.sizes.map((s) => (
              <SizeRow key={s} name={s} cents={sizePrice(matrix, s)} onCommit={(p) => edit((m) => setSizes(m, [s], p))} />
            ));
          }
          const g = run.group;
          const expanded = open[g] === true;
          return (
            <div key={`g-${g}`}>
              <div className="flex items-center justify-between gap-2 bg-muted/40 px-2.5 py-1.5">
                <button
                  type="button"
                  className="flex min-w-0 items-center gap-1 text-sm font-semibold"
                  aria-expanded={expanded}
                  onClick={() => setOpen((o) => ({ ...o, [g]: !expanded }))}
                >
                  {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                  <span className="truncate">{g}</span>
                  <span className="text-xs font-normal text-muted-foreground">({run.sizes.length} beden)</span>
                </button>
                <PriceInput className="w-28 shrink-0" label={`${g} grup fiyatı`} cents={sizesPrice(matrix, run.sizes)} placeholder={MixedPlaceholder} onCommit={(p) => edit((m) => setSizes(m, run.sizes, p))} />
              </div>
              {expanded &&
                run.sizes.map((s) => (
                  <SizeRow
                    key={s}
                    name={s.slice(g.length).replace(/^\s*\/\s*/, "") || s}
                    cents={sizePrice(matrix, s)}
                    indent
                    onCommit={(p) => edit((m) => setSizes(m, [s], p))}
                  />
                ))}
            </div>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Grup fiyatı gruptaki tüm bedenlere yazılır; &quot;karışık&quot; bedenlerin farklı fiyatlı olduğunu gösterir. Bir
        bedenin fiyatı tüm renklerine uygulanır.
      </p>
    </div>
  );
}

function SizeRow({ name, cents, onCommit, indent }: { name: string; cents: number | null; onCommit: (c: number) => void; indent?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-2 px-2.5 py-1.5", indent && "pl-8")}>
      <span className="min-w-0 truncate text-sm">{name}</span>
      <PriceInput className="w-28 shrink-0" label={`${name} fiyatı`} cents={cents} placeholder={MixedPlaceholder} onCommit={onCommit} />
    </div>
  );
}

// --- Beden x renk matrisi ---------------------------------------------------------------------

const MatrixCell = memo(function MatrixCell({
  size,
  color,
  cents,
  off,
  onSet,
}: {
  size: string;
  color: string;
  cents: number;
  off: boolean;
  onSet: (size: string, color: string, cents: number) => void;
}) {
  return (
    <td className={cn("p-1", off && "opacity-50")}>
      <PriceInput className="w-24" label={`${size} / ${color}`} cents={cents} onCommit={(c) => onSet(size, color, c)} />
    </td>
  );
});

function BothInputs({
  axes,
  matrix,
  edit,
}: {
  axes: PricingAxes;
  matrix: PriceMatrixEntry[];
  edit: (fn: (m: PriceMatrixEntry[]) => PriceMatrixEntry[]) => void;
}) {
  const [scope, setScopeState] = useState<FillScope>({ kind: "all" });
  const [fill, setFill] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const groups = useMemo(() => sizeRuns(axes.sizes).flatMap((r) => (r.group ? [r.group] : [])), [axes.sizes]);
  const items = useMemo(
    () => [
      { value: "all", label: "Tümü" },
      ...groups.map((g) => ({ value: scopeToValue({ kind: "group", group: g }), label: `Grup: ${g}` })),
      ...axes.sizes.map((s) => ({ value: scopeToValue({ kind: "size", size: s }), label: `${axes.sizeName}: ${s}` })),
      ...axes.colors.map((c) => ({ value: scopeToValue({ kind: "color", color: c }), label: `${axes.colorName}: ${c}` })),
    ],
    [groups, axes],
  );
  const effScope = items.some((i) => i.value === scopeToValue(scope)) ? scope : ({ kind: "all" } as FillScope);

  const cellMap = useMemo(() => new Map(matrix.map((e) => [`${e.keys[0]}\u0001${e.keys[1]}`, e])), [matrix]);
  const onSet = useCallback((s: string, c: string, cents: number) => edit((m) => setCell(m, s, c, cents)), [edit]);

  function apply() {
    const c = centsOf(fill);
    if (c == null) {
      setMessage("Geçerli bir fiyat girin.");
      return;
    }
    const problem = validatePriceCents(c);
    if (problem) {
      setMessage(problem);
      return;
    }
    edit((m) => setScope(m, effScope, c));
    setMessage("Fiyat uygulandı.");
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 rounded-xl border p-3">
        <div className="space-y-1.5">
          <Label>Kapsam</Label>
          <SimpleSelect value={scopeToValue(effScope)} onChange={(v) => setScopeState(scopeFromValue(v))} items={items} className="w-56" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="listing-fill-price">Fiyat</Label>
          <div className="relative w-28">
            <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-xs text-muted-foreground">$</span>
            <Input
              id="listing-fill-price"
              inputMode="decimal"
              className="h-8 pl-5 text-xs"
              placeholder="0.00"
              value={fill}
              onChange={(e) => setFill(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  apply();
                }
              }}
            />
          </div>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={apply}>
          Fiyat uygula
        </Button>
        {message && (
          <span className="text-xs text-muted-foreground" role="status">
            {message}
          </span>
        )}
      </div>

      <div className="max-h-[30rem] overflow-auto rounded-xl border">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-20 bg-background">
            <tr>
              <th className="sticky left-0 z-30 min-w-28 bg-background p-1.5 text-left font-medium">
                {axes.sizeName} \ {axes.colorName}
              </th>
              {axes.colors.map((c) => (
                <th key={c} className="min-w-24 whitespace-nowrap p-1 font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {axes.sizes.map((s) => (
              <tr key={s} className="border-t">
                <td className="sticky left-0 z-10 bg-background p-1 font-medium">
                  {s}
                </td>
                {axes.colors.map((c) => {
                  const e = cellMap.get(`${s}\u0001${c}`);
                  return <MatrixCell key={c} size={s} color={c} cents={e?.priceCents ?? 0} off={e?.enabled === false} onSet={onSet} />;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">Soluk hücreler devre dışı kombinasyonlardır (fiyatları yine de saklanır).</p>
    </div>
  );
}

// --- Etkin / devre disi izgarasi ----------------------------------------------------------------

function TogglePart({
  axes,
  matrix,
  edit,
}: {
  axes: PricingAxes;
  matrix: PriceMatrixEntry[];
  edit: (fn: (m: PriceMatrixEntry[]) => PriceMatrixEntry[]) => void;
}) {
  // Devre disi degerler izgarada gosterilmez (zaten hic bir kombinasyonu sunulmaz); anahtarlar sira numarasidir.
  const shownSizes = useMemo(() => axes.sizes.filter((s) => !axes.offSizes.has(s)), [axes]);
  const shownColors = useMemo(() => axes.colors.filter((c) => !axes.offColors.has(c)), [axes]);
  const sizeRows: PricingSizeRow[] = useMemo(() => shownSizes.map((v, i) => ({ key: `s${i}`, value: v, price: "", cost: "" })), [shownSizes]);
  const colorRows: PricingColorRow[] = useMemo(() => shownColors.map((v, i) => ({ key: `c${i}`, value: v, price: "", cost: "" })), [shownColors]);

  const cells: CellMap = useMemo(() => {
    const out: CellMap = {};
    for (const e of matrix) {
      if (e.enabled !== false) continue;
      const si = shownSizes.indexOf(e.keys[0]);
      const ci = shownColors.indexOf(e.keys[1]);
      if (si >= 0 && ci >= 0) out[`s${si}|c${ci}`] = { price: "", cost: "", off: true };
    }
    return out;
  }, [matrix, shownSizes, shownColors]);

  const cellsRef = useRef(cells);
  useEffect(() => {
    cellsRef.current = cells;
  });

  const onCells = useCallback(
    (updater: (prev: CellMap) => CellMap) => {
      const next = updater(cellsRef.current);
      edit((m) =>
        m.map((e) => {
          const si = shownSizes.indexOf(e.keys[0]);
          const ci = shownColors.indexOf(e.keys[1]);
          if (si < 0 || ci < 0) return e;
          const off = next[`s${si}|c${ci}`]?.off === true;
          if (off === (e.enabled === false)) return e;
          return off ? { ...e, enabled: false } : { keys: e.keys, priceCents: e.priceCents };
        }),
      );
    },
    [edit, shownSizes, shownColors],
  );

  return (
    <ComboToggleGrid sizes={sizeRows} colors={colorRows} cells={cells} onCells={onCells} sizeName={axes.sizeName} colorName={axes.colorName} />
  );
}
