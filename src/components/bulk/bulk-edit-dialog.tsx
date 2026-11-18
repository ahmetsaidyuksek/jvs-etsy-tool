"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { COLUMN_BY_KEY, formatList, parseList, parseNumber, parsePriceList, type BulkRow } from "@/lib/bulk/columns";
import {
  LISTING_STATE_LABELS,
  WHO_MADE_LABELS,
  whenMadeLabel,
  type Option,
  type TaxonomyOption,
} from "@/lib/etsy/options";
import { LISTING_STATES, MAX_TAGS, WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { PRICE_MAX_USD, PRICE_MIN_USD, QUANTITY_MAX, QUANTITY_MIN, validatePriceUsd, validateQuantity, validateTag } from "@/lib/etsy/limits";
import { TaxonomyPicker } from "./taxonomy-picker";
import type { GridRow } from "./types";

export type BulkEditKind =
  | "price"
  | "quantity"
  | "tags"
  | "category"
  | "state"
  | "who_made"
  | "when_made"
  | "shipping"
  | "return";

/** Satira uygulanacak degisiklik ya da atlama nedeni. */
export type RowPatch = Partial<BulkRow> | { skip: string };
export type PatchFn = (row: GridRow) => RowPatch;

const TITLES: Record<BulkEditKind, string> = {
  price: "Fiyatı değiştir",
  quantity: "Adedi ayarla",
  tags: "Etiketleri değiştir",
  category: "Kategori ata",
  state: "Durum ata",
  who_made: "“Kim yaptı” ata",
  when_made: "“Ne zaman yapıldı” ata",
  shipping: "Kargo profili ata",
  return: "İade politikası ata",
};

function SimpleSelect({
  value,
  onChange,
  items,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  items: Option[];
  label: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => v != null && onChange(String(v))} items={items}>
      <SelectTrigger aria-label={label} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {items.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function RadioRow<T extends string>({
  value,
  onChange,
  items,
  name,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string }[];
  name: string;
}) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1">
      {items.map((i) => (
        <label key={i.value} className="flex cursor-pointer items-center gap-1.5 text-sm">
          <input type="radio" name={name} checked={value === i.value} onChange={() => onChange(i.value)} />
          {i.label}
        </label>
      ))}
    </div>
  );
}

const DEFAULT_PICK = "__default";

function money(n: number): string {
  return n.toFixed(2);
}

export function BulkEditDialog({
  kind,
  count,
  shipping,
  returns,
  taxonomy,
  onClose,
  onApply,
}: {
  kind: BulkEditKind | null;
  count: number;
  shipping: Option[];
  returns: Option[];
  taxonomy: TaxonomyOption[];
  onClose: () => void;
  onApply: (patch: PatchFn) => void;
}) {
  return (
    <Dialog open={kind !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        {kind && (
          <EditBody
            key={kind}
            kind={kind}
            count={count}
            shipping={shipping}
            returns={returns}
            taxonomy={taxonomy}
            onClose={onClose}
            onApply={onApply}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditBody({
  kind,
  count,
  shipping,
  returns,
  taxonomy,
  onClose,
  onApply,
}: {
  kind: BulkEditKind;
  count: number;
  shipping: Option[];
  returns: Option[];
  taxonomy: TaxonomyOption[];
  onClose: () => void;
  onApply: (patch: PatchFn) => void;
}) {
  // fiyat
  const [priceMode, setPriceMode] = useState<"set" | "pct" | "fixed">("set");
  const [amount, setAmount] = useState("");
  const [round99, setRound99] = useState(false);
  const [applyVariations, setApplyVariations] = useState(true);
  // adet
  const [qty, setQty] = useState("");
  // etiket
  const [tagMode, setTagMode] = useState<"add" | "remove" | "replace">("add");
  const [tagText, setTagText] = useState("");
  // secimler
  const [stateValue, setStateValue] = useState<string>("draft");
  const [whoValue, setWhoValue] = useState<string>("someone_else");
  const [whenValue, setWhenValue] = useState<string>("made_to_order");
  const [pickValue, setPickValue] = useState<string>(DEFAULT_PICK);
  const [manualValue, setManualValue] = useState("");

  const amountNum = parseNumber(amount);

  function finish(patch: PatchFn) {
    onApply(patch);
    onClose();
  }

  // --- Gecerlilik ve uygulama ---
  let valid = true;
  let apply: (() => void) | null = null;
  let body: React.ReactNode = null;

  if (kind === "price") {
    valid = amountNum != null && (priceMode !== "set" || validatePriceUsd(amountNum) == null);
    const transform = (p: number): number => {
      let r = priceMode === "set" ? (amountNum ?? 0) : priceMode === "pct" ? p * (1 + (amountNum ?? 0) / 100) : p + (amountNum ?? 0);
      if (round99) r = Math.floor(r) + 0.99;
      return Math.round(r * 100) / 100;
    };
    apply = () =>
      finish((row) => {
        const current = parseNumber(row.price);
        if (priceMode !== "set" && current == null) return { skip: "Fiyat okunamadı" };
        const next = transform(current ?? 0);
        const priceProblem = validatePriceUsd(next);
        if (priceProblem) return { skip: `Yeni fiyat: ${priceProblem}` };
        const patch: Partial<BulkRow> = { price: money(next) };
        const vp = parsePriceList(row.variation_1_prices);
        if (applyVariations && vp.length > 0) {
          const out: string[] = [];
          for (const v of vp) {
            const n = parseNumber(v);
            if (n == null) return { skip: "Varyasyon fiyatı okunamadı" };
            const t = transform(n);
            if (validatePriceUsd(t) != null) return { skip: `Yeni varyasyon fiyatı $${PRICE_MIN_USD.toFixed(2)} – $${PRICE_MAX_USD.toLocaleString("en-US")} dışında` };
            out.push(money(t));
          }
          patch.variation_1_prices = formatList(out);
        }
        return patch;
      });
    body = (
      <div className="space-y-3">
        <RadioRow
          name="price-mode"
          value={priceMode}
          onChange={setPriceMode}
          items={[
            { value: "set", label: "Sabit fiyat yap" },
            { value: "pct", label: "Yüzde artır/azalt" },
            { value: "fixed", label: "Tutar artır/azalt" },
          ]}
        />
        <div className="space-y-1.5">
          <Label htmlFor="bulk-amount">
            {priceMode === "set" ? "Yeni fiyat ($)" : priceMode === "pct" ? "Yüzde (ör. 10 veya -5)" : "Tutar ($, ör. 2 veya -1,5)"}
          </Label>
          <Input id="bulk-amount" autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={round99} onChange={(e) => setRound99(e.target.checked)} />
          Sonucu .99&apos;a yuvarla (ör. 24,30 → 24,99)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={applyVariations} onChange={(e) => setApplyVariations(e.target.checked)} />
          Varyasyon fiyatlarına da uygula
        </label>
      </div>
    );
  } else if (kind === "quantity") {
    const q = parseNumber(qty);
    valid = validateQuantity(q) == null;
    apply = () => finish(() => ({ quantity: String(q) }));
    body = (
      <div className="space-y-1.5">
        <Label htmlFor="bulk-qty">Adet ({QUANTITY_MIN}–{QUANTITY_MAX})</Label>
        <Input id="bulk-qty" autoFocus inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
      </div>
    );
  } else if (kind === "tags") {
    const list = parseList(tagText).map((t) => t.toLowerCase());
    const badTag = list.map((t) => validateTag(t)).find((e) => e != null);
    valid = (list.length > 0 || tagMode === "replace") && list.length <= MAX_TAGS && !badTag;
    apply = () =>
      finish((row) => {
        const existing = parseList(row.tags).map((t) => t.toLowerCase());
        if (tagMode === "add") {
          const merged = [...new Set([...existing, ...list])];
          if (merged.length > MAX_TAGS) return { skip: `${MAX_TAGS} etiket sınırı aşılır (${merged.length})` };
          return { tags: formatList(merged) };
        }
        if (tagMode === "remove") {
          const drop = new Set(list);
          return { tags: formatList(existing.filter((t) => !drop.has(t))) };
        }
        return { tags: formatList([...new Set(list)]) };
      });
    body = (
      <div className="space-y-3">
        <RadioRow
          name="tag-mode"
          value={tagMode}
          onChange={setTagMode}
          items={[
            { value: "add", label: "Ekle" },
            { value: "remove", label: "Kaldır" },
            { value: "replace", label: "Tümünü değiştir" },
          ]}
        />
        <div className="space-y-1.5">
          <Label htmlFor="bulk-tags">Etiketler (virgülle ayırın)</Label>
          <Input id="bulk-tags" autoFocus value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="retro shirt, gift for her" />
          {badTag && <p className="text-xs text-destructive">{badTag}</p>}
          {list.length > MAX_TAGS && <p className="text-xs text-destructive">En fazla {MAX_TAGS} etiket.</p>}
          {tagMode === "add" && (
            <p className="text-xs text-muted-foreground">
              Etiket sayısı {MAX_TAGS}&apos;i aşacak satırlar değiştirilmez ve raporlanır.
            </p>
          )}
        </div>
      </div>
    );
  } else if (kind === "category") {
    body = (
      <TaxonomyPicker
        options={taxonomy}
        onPick={(id) => finish(() => ({ taxonomy_id: String(id) }))}
      />
    );
  } else if (kind === "state") {
    apply = () => finish(() => ({ state: stateValue }));
    body = (
      <SimpleSelect
        label="Durum"
        value={stateValue}
        onChange={setStateValue}
        items={LISTING_STATES.map((s) => ({ value: s, label: `${LISTING_STATE_LABELS[s]} (${s})` }))}
      />
    );
  } else if (kind === "who_made") {
    apply = () => finish(() => ({ who_made: whoValue }));
    body = (
      <SimpleSelect
        label="Kim yaptı"
        value={whoValue}
        onChange={setWhoValue}
        items={WHO_MADE.map((s) => ({ value: s, label: WHO_MADE_LABELS[s] }))}
      />
    );
  } else if (kind === "when_made") {
    apply = () => finish(() => ({ when_made: whenValue }));
    body = (
      <SimpleSelect
        label="Ne zaman yapıldı"
        value={whenValue}
        onChange={setWhenValue}
        items={WHEN_MADE.map((s) => ({ value: s, label: whenMadeLabel(s) }))}
      />
    );
  } else {
    const isShipping = kind === "shipping";
    const opts = isShipping ? shipping : returns;
    const column = isShipping ? "shipping_profile_id" : "return_policy_id";
    const items: Option[] = [{ value: DEFAULT_PICK, label: "Varsayılan (Ayarlar'daki)" }, ...opts];
    const value = opts.length > 0 ? (pickValue === DEFAULT_PICK ? "" : pickValue) : manualValue.trim();
    apply = () => finish(() => ({ [column]: value }) as Partial<BulkRow>);
    body =
      opts.length > 0 ? (
        <SimpleSelect label={COLUMN_BY_KEY[column].label} value={pickValue} onChange={setPickValue} items={items} />
      ) : (
        <div className="space-y-1.5">
          <p className="text-sm text-muted-foreground">
            Etsy seçenekleri alınamadı. ID&apos;yi elle girin; boş bırakırsanız varsayılan kullanılır.
          </p>
          <Input value={manualValue} onChange={(e) => setManualValue(e.target.value)} placeholder="ID" />
        </div>
      );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{TITLES[kind]}</DialogTitle>
        <DialogDescription>{count} seçili satıra uygulanır. Değişiklikler kaydedilene kadar yalnızca tabloda kalır.</DialogDescription>
      </DialogHeader>
      {body}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
        {apply && (
          <Button disabled={!valid} onClick={apply}>
            Uygula ({count})
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
