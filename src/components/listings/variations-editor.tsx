"use client";

import { useState, type KeyboardEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { SKU_MAX, VARIATION_OPTIONS_MAX, VARIATION_VALUE_MAX, validateVariationValue } from "@/lib/etsy/limits";
import { emptyVariationRow, newKey, variationRowErrors, type VariationRow } from "./form-values";

const MAX_PROPERTIES = 2;
const TOO_MANY_PROPERTIES = "En fazla 2 varyasyon özelliği (ör. Beden, Renk) kullanılabilir";

export function VariationsEditor({
  rows,
  onChange,
  error,
  hidePrice = false,
}: {
  rows: VariationRow[];
  onChange: (next: VariationRow[]) => void;
  error?: string;
  /** Fiyat bloku gosteriliyorsa tekil deger fiyati girisi gizlenir (matris tek kaynak) */
  hidePrice?: boolean;
}) {
  const headCols = hidePrice
    ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem_minmax(0,1fr)_auto_auto]"
    : "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem_6rem_minmax(0,1fr)_auto_auto]";
  const rowCols = hidePrice
    ? "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem_minmax(0,1fr)_auto_auto]"
    : "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_6rem_6rem_minmax(0,1fr)_auto_auto]";
  const [quickName, setQuickName] = useState("");
  const [quickValues, setQuickValues] = useState("");
  const [quickError, setQuickError] = useState<string | null>(null);

  function update(key: string, patch: Partial<VariationRow>) {
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function quickAdd() {
    const name = quickName.trim();
    const values = [...new Set(quickValues.split(",").map((s) => s.trim()).filter(Boolean))];
    if (!name) {
      setQuickError("Özellik adı girin (ör. Size)");
      return;
    }
    if (values.length === 0) {
      setQuickError("En az bir değer girin (ör. S, M, L)");
      return;
    }
    const nameErr = validateVariationValue(name, "Özellik adı");
    if (nameErr) {
      setQuickError(nameErr);
      return;
    }
    const valueErr = values.map((v) => validateVariationValue(v)).find((x) => x != null);
    if (valueErr) {
      setQuickError(valueErr);
      return;
    }
    const sameProp = rows.filter((r) => r.propertyName.trim() === name).length;
    if (sameProp + values.length > VARIATION_OPTIONS_MAX) {
      setQuickError(`Bir varyasyonda en fazla ${VARIATION_OPTIONS_MAX} seçenek olabilir`);
      return;
    }
    const names = new Set(rows.map((r) => r.propertyName.trim()).filter(Boolean));
    names.add(name);
    if (names.size > MAX_PROPERTIES) {
      setQuickError(TOO_MANY_PROPERTIES);
      return;
    }
    const existing = new Set(
      rows.filter((r) => r.propertyName.trim() === name).map((r) => r.value.trim().toLowerCase()),
    );
    const added = values
      .filter((v) => !existing.has(v.toLowerCase()))
      .map((value) => ({ ...emptyVariationRow(), key: newKey(), propertyName: name, value }));
    onChange([...rows, ...added]);
    setQuickValues("");
    setQuickError(null);
  }

  function noEnterSubmit(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      quickAdd();
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
        <p className="text-sm font-medium">Hızlı ekle</p>
        <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
          <Input
            aria-label="Özellik adı"
            placeholder="Özellik (ör. Size)"
            maxLength={VARIATION_VALUE_MAX}
            list="variation-property-names"
            value={quickName}
            onChange={(e) => setQuickName(e.target.value)}
            onKeyDown={noEnterSubmit}
          />
          <datalist id="variation-property-names">
            <option value="Size" />
            <option value="Color" />
          </datalist>
          <Input
            aria-label="Değerler"
            placeholder="Değerler, virgülle (ör. S, M, L, XL)"
            value={quickValues}
            onChange={(e) => setQuickValues(e.target.value)}
            onKeyDown={noEnterSubmit}
          />
          <Button type="button" variant="secondary" onClick={quickAdd}>
            <Plus /> Ekle
          </Button>
        </div>
        {quickError && <p className="text-xs text-destructive">{quickError}</p>}
      </div>

      {rows.length > 0 && (
        <div className="space-y-2">
          <div className={`hidden gap-2 px-1 text-xs font-medium text-muted-foreground md:grid ${headCols}`}>
            <span>Özellik adı</span>
            <span>Değer</span>
            {!hidePrice && <span>Fiyat ($)</span>}
            <span>Stok</span>
            <span>SKU</span>
            <span className="w-16 text-center">Aktif</span>
            <span className="w-8" />
          </div>
          {rows.map((r) => {
            const re = variationRowErrors(r);
            const rowMessages = [...new Set(Object.values(re))];
            return (
            <div key={r.key} className="space-y-1">
            <div
              className={`grid grid-cols-1 gap-2 rounded-lg border p-2 md:items-center md:border-0 md:p-0 ${rowCols}`}
            >
              <Input
                aria-label="Özellik adı"
                placeholder="Size"
                maxLength={VARIATION_VALUE_MAX}
                aria-invalid={re.propertyName ? true : undefined}
                value={r.propertyName}
                onChange={(e) => update(r.key, { propertyName: e.target.value })}
              />
              <Input
                aria-label="Değer"
                placeholder="M"
                maxLength={VARIATION_VALUE_MAX}
                aria-invalid={re.value ? true : undefined}
                value={r.value}
                onChange={(e) => update(r.key, { value: e.target.value })}
              />
              {!hidePrice && (
                <Input
                  aria-label="Fiyat (dolar)"
                  inputMode="decimal"
                  placeholder="İlan fiyatı"
                  aria-invalid={re.price ? true : undefined}
                  value={r.price}
                  onChange={(e) => update(r.key, { price: e.target.value })}
                />
              )}
              <Input
                aria-label="Stok"
                inputMode="numeric"
                placeholder="İlan adedi"
                aria-invalid={re.quantity ? true : undefined}
                value={r.quantity}
                onChange={(e) => update(r.key, { quantity: e.target.value })}
              />
              <Input
                aria-label="SKU"
                placeholder="SKU"
                maxLength={SKU_MAX}
                aria-invalid={re.sku ? true : undefined}
                value={r.sku}
                onChange={(e) => update(r.key, { sku: e.target.value })}
              />
              <label className="flex items-center justify-between gap-2 text-sm md:w-16 md:justify-center">
                <span className="md:sr-only">Aktif</span>
                <Switch
                  size="sm"
                  checked={r.isEnabled}
                  onCheckedChange={(checked) => update(r.key, { isEnabled: checked })}
                  aria-label="Aktif"
                />
              </label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Satırı sil"
                onClick={() => onChange(rows.filter((x) => x.key !== r.key))}
              >
                <Trash2 />
              </Button>
            </div>
            {rowMessages.length > 0 && <p className="px-1 text-xs text-destructive">{rowMessages.join(" · ")}</p>}
            </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...rows, emptyVariationRow()])}>
          <Plus /> Satır ekle
        </Button>
        <p className="text-xs text-muted-foreground">
          {hidePrice ? "Fiyatlar aşağıdaki \"Varyasyon Fiyatları\" bloğundan yönetilir; stok boş bırakılırsa ilanın adedi kullanılır." : "Fiyat ve stok boş bırakılırsa ilanın fiyatı ve adedi kullanılır."} Ad ve değerler en fazla {VARIATION_VALUE_MAX} karakter, parantez içermez.
        </p>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
