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
import { formatList, parseList, parseNumber, parsePriceList, type BulkRow } from "@/lib/bulk/columns";
import { WHO_MADE_LABELS, whenMadeLabel, type Option, type TaxonomyOption } from "@/lib/etsy/options";
import { useT } from "@/lib/i18n/client";
import { LISTING_STATES, MAX_TAG_LENGTH, MAX_TAGS, WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { ListTable } from "@/components/ui/list-table";
import { PRICE_MAX_USD, PRICE_MIN_USD, QUANTITY_MAX, QUANTITY_MIN, charCount, validatePriceUsd, validateQuantity, validateTag } from "@/lib/etsy/limits";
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

type DialogProps = {
  kind: BulkEditKind | null;
  count: number;
  shipping: Option[];
  returns: Option[];
  taxonomy: TaxonomyOption[];
  /** true = degisiklik hemen kaydedilir (liste gorunumu); false = yalnizca tabloda kalir */
  immediate?: boolean;
  onClose: () => void;
  onApply: (patch: PatchFn) => void;
};

export function BulkEditDialog({ kind, immediate, ...rest }: DialogProps) {
  return (
    <Dialog open={kind !== null} onOpenChange={(o) => !o && rest.onClose()}>
      <DialogContent className="sm:max-w-md">{kind && <EditBody key={kind} kind={kind} immediate={immediate} {...rest} />}</DialogContent>
    </Dialog>
  );
}

function EditBody({
  kind,
  count,
  shipping,
  returns,
  taxonomy,
  immediate,
  onClose,
  onApply,
}: Omit<DialogProps, "kind"> & { kind: BulkEditKind }) {
  const t = useT();
  // fiyat
  const [priceMode, setPriceMode] = useState<"set" | "pct" | "fixed">("set");
  const [amount, setAmount] = useState("");
  const [round99, setRound99] = useState(false);
  const [applyVariations, setApplyVariations] = useState(true);
  // adet
  const [qty, setQty] = useState("");
  // etiket
  const [tagMode, setTagMode] = useState<"add" | "remove" | "replace">("add");
  const [tagList, setTagList] = useState<string[]>([]);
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
        if (priceMode !== "set" && current == null) return { skip: t("bulk.edit.skip.priceUnreadable") };
        const next = transform(current ?? 0);
        const priceProblem = validatePriceUsd(next);
        if (priceProblem) return { skip: t("bulk.edit.skip.newPrice", { problem: priceProblem }) };
        const patch: Partial<BulkRow> = { price: money(next) };
        const vp = parsePriceList(row.variation_1_prices);
        if (applyVariations && vp.length > 0) {
          const out: string[] = [];
          for (const v of vp) {
            const n = parseNumber(v);
            if (n == null) return { skip: t("bulk.edit.skip.variationUnreadable") };
            const tv = transform(n);
            if (validatePriceUsd(tv) != null) {
              return {
                skip: t("bulk.edit.skip.variationRange", { min: PRICE_MIN_USD.toFixed(2), max: PRICE_MAX_USD.toLocaleString("en-US") }),
              };
            }
            out.push(money(tv));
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
            { value: "set", label: t("bulk.edit.price.set") },
            { value: "pct", label: t("bulk.edit.price.pct") },
            { value: "fixed", label: t("bulk.edit.price.fixed") },
          ]}
        />
        <div className="space-y-1.5">
          <Label htmlFor="bulk-amount">
            {priceMode === "set" ? t("bulk.edit.price.setLabel") : priceMode === "pct" ? t("bulk.edit.price.pctLabel") : t("bulk.edit.price.fixedLabel")}
          </Label>
          <Input id="bulk-amount" autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={round99} onChange={(e) => setRound99(e.target.checked)} />
          {t("bulk.edit.price.round99")}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={applyVariations} onChange={(e) => setApplyVariations(e.target.checked)} />
          {t("bulk.edit.price.applyVariations")}
        </label>
      </div>
    );
  } else if (kind === "quantity") {
    const q = parseNumber(qty);
    valid = validateQuantity(q) == null;
    apply = () => finish(() => ({ quantity: String(q) }));
    body = (
      <div className="space-y-1.5">
        <Label htmlFor="bulk-qty">{t("bulk.edit.quantity.label", { min: QUANTITY_MIN, max: QUANTITY_MAX })}</Label>
        <Input id="bulk-qty" autoFocus inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
      </div>
    );
  } else if (kind === "tags") {
    const list = tagList;
    const badTag = list.map((x) => validateTag(x)).find((e) => e != null);
    valid = (list.length > 0 || tagMode === "replace") && list.length <= MAX_TAGS && !badTag;
    apply = () =>
      finish((row) => {
        const existing = parseList(row.tags).map((x) => x.toLowerCase());
        if (tagMode === "add") {
          const merged = [...new Set([...existing, ...list])];
          if (merged.length > MAX_TAGS) return { skip: t("bulk.edit.skip.tagLimit", { max: MAX_TAGS, count: merged.length }) };
          return { tags: formatList(merged) };
        }
        if (tagMode === "remove") {
          const drop = new Set(list);
          return { tags: formatList(existing.filter((x) => !drop.has(x))) };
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
            { value: "add", label: t("bulk.edit.tags.add") },
            { value: "remove", label: t("bulk.edit.tags.remove") },
            { value: "replace", label: t("bulk.edit.tags.replace") },
          ]}
        />
        <div className="space-y-1.5">
          <Label htmlFor="bulk-tags">{t("bulk.edit.tags.label")}</Label>
          <ListTable id="bulk-tags" value={tagList} onChange={setTagList} max={MAX_TAGS} maxLength={MAX_TAG_LENGTH} normalize={(s) => s.trim().toLowerCase()} countChars={charCount} check={(v) => validateTag(v)} invalid={validateTag} placeholder="retro shirt" />
          {badTag && <p className="text-xs text-destructive">{badTag}</p>}
          {tagMode === "add" && <p className="text-xs text-muted-foreground">{t("bulk.edit.tags.addHint", { max: MAX_TAGS })}</p>}
        </div>
      </div>
    );
  } else if (kind === "category") {
    body = <TaxonomyPicker options={taxonomy} onPick={(id) => finish(() => ({ taxonomy_id: String(id) }))} />;
  } else if (kind === "state") {
    apply = () => finish(() => ({ state: stateValue }));
    body = (
      <SimpleSelect
        label={t("bulk.edit.state.label")}
        value={stateValue}
        onChange={setStateValue}
        items={LISTING_STATES.map((s) => ({ value: s, label: `${t(`listings.state.${s}`)} (${s})` }))}
      />
    );
  } else if (kind === "who_made") {
    apply = () => finish(() => ({ who_made: whoValue }));
    body = (
      <SimpleSelect
        label={t("bulk.edit.whoMade.label")}
        value={whoValue}
        onChange={setWhoValue}
        items={WHO_MADE.map((s) => ({ value: s, label: WHO_MADE_LABELS[s] }))}
      />
    );
  } else if (kind === "when_made") {
    apply = () => finish(() => ({ when_made: whenValue }));
    body = (
      <SimpleSelect
        label={t("bulk.edit.whenMade.label")}
        value={whenValue}
        onChange={setWhenValue}
        items={WHEN_MADE.map((s) => ({ value: s, label: whenMadeLabel(s) }))}
      />
    );
  } else {
    const isShipping = kind === "shipping";
    const opts = isShipping ? shipping : returns;
    const column = isShipping ? "shipping_profile_id" : "return_policy_id";
    const items: Option[] = [{ value: DEFAULT_PICK, label: t("bulk.edit.default") }, ...opts];
    const value = opts.length > 0 ? (pickValue === DEFAULT_PICK ? "" : pickValue) : manualValue.trim();
    apply = () => finish(() => ({ [column]: value }) as Partial<BulkRow>);
    body =
      opts.length > 0 ? (
        <SimpleSelect label={t(`bulk.columns.${column}`)} value={pickValue} onChange={setPickValue} items={items} />
      ) : (
        <div className="space-y-1.5">
          <p className="text-sm text-muted-foreground">{t("bulk.edit.manualHint")}</p>
          <Input value={manualValue} onChange={(e) => setManualValue(e.target.value)} placeholder={t("bulk.edit.manualPlaceholder")} />
        </div>
      );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t(`bulk.edit.title.${kind}`)}</DialogTitle>
        <DialogDescription>{t(immediate ? "bulk.edit.noteImmediate" : "bulk.edit.noteGrid", { count })}</DialogDescription>
      </DialogHeader>
      {body}
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {t("bulk.cancel")}
        </Button>
        {apply && (
          <Button disabled={!valid} onClick={apply}>
            {t("bulk.edit.apply", { count })}
          </Button>
        )}
      </DialogFooter>
    </>
  );
}
