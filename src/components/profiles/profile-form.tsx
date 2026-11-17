"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Info, Plus, Save, Search, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { TagInput } from "@/components/listings/tag-input";
import { TaxonomyDialog } from "@/components/bulk/taxonomy-picker";
import { createProfileAction, updateProfileAction } from "@/app/(dashboard)/profiles/actions";
import { WHO_MADE_LABELS, whenMadeLabel, type Option, type TaxonomyOption } from "@/lib/etsy/options";
import { MAX_MATERIALS, WHEN_MADE, WHO_MADE, type WhenMade, type WhoMade } from "@/lib/listing-types";
import { cleanDesignName } from "@/lib/profiles/build-listing";
import { sizeEconomics, type EtsyFeeConfig } from "@/lib/profiles/fees";
import {
  MAX_COLORS,
  MAX_SIZES,
  profileInputSchema,
  type ProfileDTO,
  type ProfileInput,
  type Shade,
} from "@/lib/profiles/types";
import { cn } from "@/lib/utils";

export type ProfileFormOptions = {
  shippingProfiles: Option[];
  returnPolicies: Option[];
  productionPartners: Option[];
  readinessStates: Option[];
  taxonomy: TaxonomyOption[];
  /** Etsy'den secenekler alinamadiysa (bagli degil / hata) mesaj */
  error: string | null;
};

type SizeRow = { key: string; value: string; price: string; cost: string };
type ColorRow = { key: string; value: string; shade: Shade };

type Values = {
  name: string;
  isActive: boolean;
  titleSuffix: string;
  description: string;
  price: string;
  quantity: string;
  notes: string;
  sizeName: string;
  sizes: SizeRow[];
  colorName: string;
  colors: ColorRow[];
  taxonomyId: number | null;
  shippingProfileId: string;
  returnPolicyId: string;
  readinessStateId: string;
  productionPartnerIds: string[];
  materials: string[];
  whoMade: WhoMade;
  whenMade: WhenMade;
  isDigital: boolean;
  baseCost: string;
  buyerShipping: string;
};

let seq = 0;
const nextKey = () => `r${++seq}`;

function dollars(cents: number | null): string {
  return cents == null ? "" : (cents / 100).toFixed(2);
}

function initialValues(p: ProfileDTO | null): Values {
  return {
    name: p?.name ?? "",
    isActive: p?.isActive ?? true,
    titleSuffix: p?.titleSuffix ?? "",
    description: p?.description ?? "",
    price: p ? dollars(p.price) : "",
    quantity: String(p?.quantity ?? 999),
    notes: p?.notes ?? "",
    sizeName: p?.sizeName ?? "Size",
    sizes: (p?.sizes ?? []).map((s) => ({
      key: nextKey(),
      value: s.value,
      price: dollars(s.priceCents),
      cost: dollars(s.costCents),
    })),
    colorName: p?.colorName ?? "Color",
    colors: (p?.colors ?? []).map((c) => ({ key: nextKey(), value: c.value, shade: c.shade })),
    taxonomyId: p?.taxonomyId ?? null,
    shippingProfileId: p?.shippingProfileId ?? "",
    returnPolicyId: p?.returnPolicyId ?? "",
    readinessStateId: p?.readinessStateId ?? "",
    productionPartnerIds: p?.productionPartnerIds ?? [],
    materials: p?.materials ?? [],
    whoMade: p?.whoMade ?? "i_did",
    whenMade: p?.whenMade ?? "made_to_order",
    isDigital: p?.isDigital ?? false,
    baseCost: dollars(p?.baseCostCents ?? null),
    buyerShipping: dollars(p?.buyerShippingCents ?? null),
  };
}

/** Bos -> null; gecersiz -> NaN (zod "sayi olmali" der); "12,5" ve "12.5" kabul edilir. */
function num(s: string): number | null {
  const t = s.trim().replace(",", ".");
  if (t === "") return null;
  return Number(t);
}

function toInput(v: Values): ProfileInput {
  const qty = num(v.quantity);
  return {
    name: v.name,
    isActive: v.isActive,
    titleSuffix: v.titleSuffix,
    description: v.description,
    price: num(v.price) as number,
    quantity: qty ?? 999,
    sizeName: v.sizeName,
    sizes: v.sizes.map((s) => ({ value: s.value, price: num(s.price), cost: num(s.cost) })),
    colorName: v.colorName,
    colors: v.colors.map((c) => ({ value: c.value, shade: c.shade })),
    taxonomyId: v.taxonomyId,
    shippingProfileId: v.shippingProfileId.trim() || null,
    returnPolicyId: v.returnPolicyId.trim() || null,
    readinessStateId: v.readinessStateId.trim() || null,
    productionPartnerIds: v.productionPartnerIds,
    materials: v.materials,
    whoMade: v.whoMade,
    whenMade: v.whenMade,
    isDigital: v.isDigital,
    baseCost: num(v.baseCost),
    buyerShipping: num(v.buyerShipping),
    notes: v.notes.trim() || null,
  };
}

function splitList(text: string): string[] {
  return text
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function usd(cents: number): string {
  return `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

// --- Kucuk bilesenler ----------------------------------------------------------

const NONE = "__none__";

function OptionSelect({
  id,
  value,
  onChange,
  items,
  placeholder,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  items: Option[];
  placeholder: string;
}) {
  const all = useMemo(() => [{ value: NONE, label: "Varsayılanı kullan" }, ...items], [items]);
  // Kayitli deger listede yoksa (ornegin baska bir magaza) yine de gorunsun
  const known = value === "" || items.some((i) => i.value === value);
  const shown = known ? all : [...all, { value, label: `#${value}` }];
  return (
    <Select value={value === "" ? NONE : value} onValueChange={(v) => onChange(v == null || v === NONE ? "" : String(v))} items={shown}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {shown.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-destructive">{message}</p> : null;
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="space-y-5">{children}</CardContent>
    </Card>
  );
}

function MoneyInput({
  id,
  value,
  onChange,
  placeholder = "0.00",
  invalid,
  label,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  invalid?: boolean;
  label?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-sm text-muted-foreground">$</span>
      <Input
        id={id}
        aria-label={label}
        inputMode="decimal"
        className="pl-6"
        placeholder={placeholder}
        value={value}
        aria-invalid={invalid ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

function MoveButtons({ index, count, onMove }: { index: number; count: number; onMove: (from: number, to: number) => void }) {
  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Yukarı taşı" disabled={index === 0} onClick={() => onMove(index, index - 1)}>
        <ArrowUp />
      </Button>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Aşağı taşı" disabled={index === count - 1} onClick={() => onMove(index, index + 1)}>
        <ArrowDown />
      </Button>
    </>
  );
}

function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function marginClass(pct: number): string {
  if (pct < 15) return "text-destructive";
  if (pct < 30) return "text-amber-600 dark:text-amber-400";
  return "text-emerald-600 dark:text-emerald-400";
}

// --- Form ------------------------------------------------------------------------

export function ProfileForm({
  profile,
  options,
  feeConfig,
}: {
  profile: ProfileDTO | null;
  options: ProfileFormOptions;
  feeConfig: Required<EtsyFeeConfig>;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => initialValues(profile));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [summary, setSummary] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const [taxOpen, setTaxOpen] = useState(false);
  const [sizeQuick, setSizeQuick] = useState("");
  const [lightQuick, setLightQuick] = useState("");
  const [darkQuick, setDarkQuick] = useState("");

  function set<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  const connected = options.error === null;
  const lightCount = values.colors.filter((c) => c.shade === "light").length;
  const darkCount = values.colors.length - lightCount;

  const taxonomyPath =
    values.taxonomyId == null
      ? null
      : (options.taxonomy.find((t) => t.id === values.taxonomyId)?.path ?? `#${values.taxonomyId}`);

  // --- Bedenler
  function addSizes() {
    const existing = new Set(values.sizes.map((s) => s.value.trim().toLowerCase()));
    const added: SizeRow[] = [];
    for (const v of splitList(sizeQuick)) {
      if (existing.has(v.toLowerCase())) continue;
      existing.add(v.toLowerCase());
      added.push({ key: nextKey(), value: v, price: "", cost: "" });
    }
    if (added.length === 0) return;
    set("sizes", [...values.sizes, ...added]);
    setSizeQuick("");
  }
  function updateSize(key: string, patch: Partial<SizeRow>) {
    set("sizes", values.sizes.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  // --- Renkler
  function addColors(text: string, shade: Shade) {
    const existing = new Set(values.colors.map((c) => c.value.trim().toLowerCase()));
    const added: ColorRow[] = [];
    for (const v of splitList(text)) {
      if (existing.has(v.toLowerCase())) continue;
      existing.add(v.toLowerCase());
      added.push({ key: nextKey(), value: v, shade });
    }
    if (added.length === 0) return;
    set("colors", [...values.colors, ...added]);
    if (shade === "light") setLightQuick("");
    else setDarkQuick("");
  }
  function updateColor(key: string, patch: Partial<ColorRow>) {
    set("colors", values.colors.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  function togglePartner(id: string, checked: boolean) {
    set(
      "productionPartnerIds",
      checked ? [...new Set([...values.productionPartnerIds, id])] : values.productionPartnerIds.filter((p) => p !== id),
    );
  }

  // --- Kar tablosu (canli)
  const economics = useMemo(() => {
    const basePrice = num(values.price);
    const baseCost = num(values.baseCost);
    const ship = num(values.buyerShipping);
    const cents = (n: number | null) => (n == null || Number.isNaN(n) ? null : Math.round(n * 100));
    const priceCents = cents(basePrice);
    if (priceCents == null || priceCents <= 0) return null;
    return sizeEconomics(
      {
        price: priceCents,
        baseCostCents: cents(baseCost),
        buyerShippingCents: cents(ship),
        sizes: values.sizes
          .filter((s) => s.value.trim())
          .map((s) => ({ value: s.value.trim(), priceCents: cents(num(s.price)), costCents: cents(num(s.cost)) })),
      },
      feeConfig,
    );
  }, [values.price, values.baseCost, values.buyerShipping, values.sizes, feeConfig]);

  const preview = `${cleanDesignName("spooky-cat_final.png")} ${values.titleSuffix.trim() || "…"}`;

  function submit() {
    const parsed = profileInputSchema.safeParse(toInput(values));
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      const messages: string[] = [];
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join(".");
        const top = String(issue.path[0] ?? "");
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
        if (!fieldErrors[top]) fieldErrors[top] = issue.message;
        if (!messages.includes(issue.message)) messages.push(issue.message);
      }
      setErrors(fieldErrors);
      setSummary(messages);
      toast.error("Lütfen formdaki hataları düzeltin.");
      return;
    }
    setErrors({});
    setSummary([]);
    startTransition(async () => {
      const input = toInput(values);
      const res = profile ? await updateProfileAction(profile.id, input) : await createProfileAction(input);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Profil kaydedildi.");
      if (!profile) router.push(`/profiles/${res.id}`);
      else router.refresh();
    });
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {summary.length > 0 && (
        <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          <p className="font-medium">Kaydedilemedi, lütfen şunları düzeltin:</p>
          <ul className="mt-1 list-disc pl-5">
            {summary.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      <Section title="Genel">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="name">Profil adı</Label>
            <Input
              id="name"
              value={values.name}
              maxLength={80}
              placeholder="Örn. Comfort Colors Tişört"
              aria-invalid={errors.name ? true : undefined}
              onChange={(e) => set("name", e.target.value)}
            />
            <FieldError message={errors.name} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="titleSuffix">Başlık eki</Label>
            <Input
              id="titleSuffix"
              value={values.titleSuffix}
              maxLength={100}
              placeholder="Örn. Comfort Colors T-Shirt"
              aria-invalid={errors.titleSuffix ? true : undefined}
              onChange={(e) => set("titleSuffix", e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Başlık önizleme: <span className="font-medium text-foreground">{preview}</span>
            </p>
            <FieldError message={errors.titleSuffix} />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="description">Açıklama</Label>
            <span className={cn("text-xs tabular-nums", values.description.length > 13000 ? "text-destructive" : "text-muted-foreground")}>
              {values.description.length}/13000
            </span>
          </div>
          <Textarea
            id="description"
            className="min-h-48"
            value={values.description}
            aria-invalid={errors.description ? true : undefined}
            onChange={(e) => set("description", e.target.value)}
            placeholder="Ürün açıklaması (İngilizce)"
          />
          <p className="text-xs text-muted-foreground">
            <code>{"{design}"}</code> yer tutucusu tasarım adıyla değişir.
          </p>
          <FieldError message={errors.description} />
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="price">Baz fiyat (USD)</Label>
            <MoneyInput id="price" value={values.price} onChange={(v) => set("price", v)} invalid={Boolean(errors.price)} />
            <FieldError message={errors.price} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quantity">Adet</Label>
            <Input
              id="quantity"
              inputMode="numeric"
              value={values.quantity}
              aria-invalid={errors.quantity ? true : undefined}
              onChange={(e) => set("quantity", e.target.value)}
            />
            <FieldError message={errors.quantity} />
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={values.isActive} onCheckedChange={(c) => set("isActive", c)} />
              Aktif
            </label>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="notes">Notlar</Label>
          <Textarea
            id="notes"
            className="min-h-16"
            value={values.notes}
            onChange={(e) => set("notes", e.target.value)}
            placeholder="Yalnızca sizin için; Etsy'ye gönderilmez."
          />
          <FieldError message={errors.notes} />
        </div>
      </Section>

      <Section title="Bedenler" description="İlanda beden varyasyonu olarak görünür. Fiyat ve maliyet boşsa baz değerler kullanılır.">
        <div className="space-y-1.5 md:max-w-xs">
          <Label htmlFor="sizeName">Varyasyon adı</Label>
          <Input id="sizeName" value={values.sizeName} maxLength={40} onChange={(e) => set("sizeName", e.target.value)} />
          <FieldError message={errors.sizeName} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="sizeQuick">Hızlı ekle</Label>
          <div className="flex gap-2">
            <Input
              id="sizeQuick"
              value={sizeQuick}
              placeholder="S, M, L, XL, 2XL"
              onChange={(e) => setSizeQuick(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addSizes();
                }
              }}
            />
            <Button type="button" variant="outline" onClick={addSizes} disabled={!sizeQuick.trim()}>
              <Plus /> Ekle
            </Button>
          </div>
        </div>

        {values.sizes.length > 0 && (
          <div className="space-y-2">
            <div className="hidden grid-cols-[1fr_8rem_8rem_6.5rem] gap-2 px-1 text-xs text-muted-foreground sm:grid">
              <span>Değer</span>
              <span>Fiyat $ (boş: baz)</span>
              <span>Maliyet $ (boş: baz)</span>
              <span />
            </div>
            {values.sizes.map((s, i) => (
              <div key={s.key} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[1fr_8rem_8rem_6.5rem]">
                <Input
                  aria-label="Beden değeri"
                  className="col-span-2 sm:col-span-1"
                  value={s.value}
                  maxLength={100}
                  onChange={(e) => updateSize(s.key, { value: e.target.value })}
                />
                <MoneyInput label="Beden fiyatı" value={s.price} onChange={(v) => updateSize(s.key, { price: v })} placeholder="baz" invalid={Boolean(errors[`sizes.${i}.price`])} />
                <MoneyInput label="Beden maliyeti" value={s.cost} onChange={(v) => updateSize(s.key, { cost: v })} placeholder="baz" invalid={Boolean(errors[`sizes.${i}.cost`])} />
                <div className="col-span-2 flex justify-end sm:col-span-1">
                  <MoveButtons index={i} count={values.sizes.length} onMove={(a, b) => set("sizes", moveItem(values.sizes, a, b))} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Bedeni kaldır" onClick={() => set("sizes", values.sizes.filter((x) => x.key !== s.key))}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground tabular-nums">
          {values.sizes.length}/{MAX_SIZES} beden
        </p>
        <FieldError message={errors.sizes} />
      </Section>

      <Section title="Renkler" description="İlanda renk varyasyonu olarak görünür.">
        <div className="space-y-1.5 md:max-w-xs">
          <Label htmlFor="colorName">Varyasyon adı</Label>
          <Input id="colorName" value={values.colorName} maxLength={40} onChange={(e) => set("colorName", e.target.value)} />
          <FieldError message={errors.colorName} />
        </div>

        <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            Açık renkli mürekkeple basılan tasarımlar yalnızca <strong>koyu</strong> kıyafetlere, koyu mürekkepli
            tasarımlar yalnızca <strong>açık</strong> kıyafetlere basılır. Tasarım &quot;her ikisi&quot; ise tüm renkler
            kullanılır.
          </span>
        </p>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="lightQuick">Açık renkler</Label>
            <div className="flex gap-2">
              <Input
                id="lightQuick"
                value={lightQuick}
                placeholder="White, Ivory, Butter"
                onChange={(e) => setLightQuick(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addColors(lightQuick, "light");
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={() => addColors(lightQuick, "light")} disabled={!lightQuick.trim()}>
                <Plus /> Ekle
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="darkQuick">Koyu renkler</Label>
            <div className="flex gap-2">
              <Input
                id="darkQuick"
                value={darkQuick}
                placeholder="Black, Navy, Forest Green"
                onChange={(e) => setDarkQuick(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addColors(darkQuick, "dark");
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={() => addColors(darkQuick, "dark")} disabled={!darkQuick.trim()}>
                <Plus /> Ekle
              </Button>
            </div>
          </div>
        </div>

        {values.colors.length > 0 && (
          <div className="space-y-2">
            {values.colors.map((c, i) => (
              <div key={c.key} className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
                <Input
                  aria-label="Renk adı"
                  value={c.value}
                  maxLength={100}
                  onChange={(e) => updateColor(c.key, { value: e.target.value })}
                />
                <div className="inline-flex rounded-lg border p-0.5" role="group" aria-label="Ton">
                  {(["light", "dark"] as const).map((shade) => (
                    <button
                      key={shade}
                      type="button"
                      aria-pressed={c.shade === shade}
                      onClick={() => updateColor(c.key, { shade })}
                      className={cn(
                        "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                        c.shade === shade ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                      )}
                    >
                      {shade === "light" ? "Açık" : "Koyu"}
                    </button>
                  ))}
                </div>
                <div className="flex">
                  <MoveButtons index={i} count={values.colors.length} onMove={(a, b) => set("colors", moveItem(values.colors, a, b))} />
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Rengi kaldır" onClick={() => set("colors", values.colors.filter((x) => x.key !== c.key))}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground tabular-nums">
          {lightCount} açık / {darkCount} koyu · toplam {values.colors.length}/{MAX_COLORS} renk
        </p>
        <FieldError message={errors.colors} />
      </Section>

      <Section title="Etsy Ayarları" description="Boş bırakılırsa Ayarlar'daki varsayılan kullanılır.">
        {!connected && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            Etsy&apos;ye bağlı değil veya seçenekler alınamadı ({options.error}). Kimlikleri elle girebilirsiniz; değerler
            yine kaydedilir.
          </p>
        )}

        <div className="space-y-2">
          <Label>Kategori (taxonomy)</Label>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium">{taxonomyPath ?? "Seçilmedi (Ayarlar'daki varsayılan)"}</span>
            {values.taxonomyId != null && (
              <Button type="button" variant="link" size="xs" onClick={() => set("taxonomyId", null)}>
                Temizle
              </Button>
            )}
          </div>
          {connected && options.taxonomy.length > 0 ? (
            <>
              <Button type="button" variant="outline" size="sm" onClick={() => setTaxOpen(true)}>
                <Search /> Kategori seç
              </Button>
              <TaxonomyDialog
                open={taxOpen}
                onOpenChange={setTaxOpen}
                options={options.taxonomy}
                onPick={(id) => {
                  set("taxonomyId", id);
                  setTaxOpen(false);
                }}
              />
            </>
          ) : (
            <Input
              aria-label="Kategori ID"
              className="md:max-w-xs"
              inputMode="numeric"
              placeholder="Kategori ID (sayı)"
              value={values.taxonomyId == null ? "" : String(values.taxonomyId)}
              onChange={(e) => {
                const n = Number(e.target.value.trim());
                set("taxonomyId", e.target.value.trim() !== "" && Number.isInteger(n) && n > 0 ? n : null);
              }}
            />
          )}
          <FieldError message={errors.taxonomyId} />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="shipping">Kargo profili</Label>
            {connected ? (
              <OptionSelect id="shipping" value={values.shippingProfileId} onChange={(v) => set("shippingProfileId", v)} items={options.shippingProfiles} placeholder="Kargo profili seçin" />
            ) : (
              <Input id="shipping" inputMode="numeric" placeholder="Kargo profili ID" value={values.shippingProfileId} onChange={(e) => set("shippingProfileId", e.target.value.trim())} />
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="return">İade politikası</Label>
            {connected ? (
              <OptionSelect id="return" value={values.returnPolicyId} onChange={(v) => set("returnPolicyId", v)} items={options.returnPolicies} placeholder="İade politikası seçin" />
            ) : (
              <Input id="return" inputMode="numeric" placeholder="İade politikası ID" value={values.returnPolicyId} onChange={(e) => set("returnPolicyId", e.target.value.trim())} />
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="readiness">Hazırlık süresi (processing profile)</Label>
            {connected ? (
              <OptionSelect id="readiness" value={values.readinessStateId} onChange={(v) => set("readinessStateId", v)} items={options.readinessStates} placeholder="Hazırlık süresi seçin" />
            ) : (
              <Input id="readiness" inputMode="numeric" placeholder="Readiness state ID" value={values.readinessStateId} onChange={(e) => set("readinessStateId", e.target.value.trim())} />
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whomade">Kim yaptı?</Label>
            <Select value={values.whoMade} onValueChange={(v) => v && set("whoMade", v as WhoMade)} items={WHO_MADE.map((v) => ({ value: v, label: WHO_MADE_LABELS[v] }))}>
              <SelectTrigger id="whomade" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {WHO_MADE.map((v) => (
                  <SelectItem key={v} value={v}>
                    {WHO_MADE_LABELS[v]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="whenmade">Ne zaman yapıldı?</Label>
            <Select value={values.whenMade} onValueChange={(v) => v && set("whenMade", v as WhenMade)} items={WHEN_MADE.map((v) => ({ value: v, label: whenMadeLabel(v) }))}>
              <SelectTrigger id="whenmade" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {WHEN_MADE.map((v) => (
                  <SelectItem key={v} value={v}>
                    {whenMadeLabel(v)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={values.isDigital} onCheckedChange={(c) => set("isDigital", c)} />
              Dijital ürün
            </label>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Üretim ortakları</Label>
          {connected && options.productionPartners.length > 0 ? (
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {options.productionPartners.map((p) => (
                <label key={p.value} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={values.productionPartnerIds.includes(p.value)} onCheckedChange={(c) => togglePartner(p.value, c === true)} />
                  {p.label}
                </label>
              ))}
            </div>
          ) : (
            <Input
              aria-label="Üretim ortağı ID'leri"
              placeholder="Üretim ortağı ID'leri (virgülle ayırın)"
              value={values.productionPartnerIds.join(", ")}
              onChange={(e) => set("productionPartnerIds", splitList(e.target.value))}
            />
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="materials">Malzemeler</Label>
          <TagInput
            id="materials"
            value={values.materials}
            onChange={(next) => set("materials", next)}
            max={MAX_MATERIALS}
            maxLength={45}
            noun="malzeme"
            placeholder="Örn. cotton, ink"
            error={errors.materials}
          />
        </div>
      </Section>

      <Section title="Maliyet ve Kâr" description="Etsy ücretleri düşüldükten sonra beden başına net kâr.">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="baseCost">Baz üretim maliyeti ($)</Label>
            <MoneyInput id="baseCost" value={values.baseCost} onChange={(v) => set("baseCost", v)} invalid={Boolean(errors.baseCost)} />
            <p className="text-xs text-muted-foreground">Kendi maliyeti olmayan bedenler için.</p>
            <FieldError message={errors.baseCost} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="buyerShipping">Alıcının ödediği kargo ($)</Label>
            <MoneyInput id="buyerShipping" value={values.buyerShipping} onChange={(v) => set("buyerShipping", v)} invalid={Boolean(errors.buyerShipping)} />
            <p className="text-xs text-muted-foreground">Yalnızca ücret hesabında kullanılır.</p>
            <FieldError message={errors.buyerShipping} />
          </div>
        </div>

        {economics ? (
          <div className="overflow-x-auto rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{values.sizeName.trim() || "Beden"}</TableHead>
                  <TableHead className="text-right">Satış fiyatı</TableHead>
                  <TableHead className="text-right">Maliyet</TableHead>
                  <TableHead className="text-right">Etsy kesintisi</TableHead>
                  <TableHead className="text-right">Net kâr</TableHead>
                  <TableHead className="text-right">Marj</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {economics.map((r) => (
                  <TableRow key={r.label}>
                    <TableCell className="font-medium">{r.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{usd(r.priceCents)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.costCents == null ? "—" : usd(r.costCents)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.result ? (
                        <Tooltip>
                          <TooltipTrigger render={<span className="cursor-help underline decoration-dotted underline-offset-4" />}>
                            {usd(r.result.feesCents)}
                          </TooltipTrigger>
                          <TooltipContent>
                            <div className="space-y-0.5 tabular-nums">
                              <div>Listeleme: {usd(r.result.fees.listingCents)}</div>
                              <div>İşlem: {usd(r.result.fees.transactionCents)}</div>
                              <div>Ödeme işleme: {usd(r.result.fees.paymentCents)}</div>
                              {r.result.fees.offsiteCents > 0 && <div>Offsite Ads: {usd(r.result.fees.offsiteCents)}</div>}
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.result ? usd(r.result.profitCents) : "—"}</TableCell>
                    <TableCell className={cn("text-right font-medium tabular-nums", r.result && marginClass(r.result.marginPct))}>
                      {r.result ? `${r.result.marginPct.toFixed(1)}%` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Kâr tablosu için geçerli bir baz fiyat girin.</p>
        )}
        <p className="text-xs text-muted-foreground">
          Ücret oranları Ayarlar &gt; Etsy Ücretleri&apos;nden değiştirilebilir. Maliyet girilmeyen bedenlerde kâr
          gösterilmez.
        </p>
      </Section>

      <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-end gap-2 border-t bg-background/90 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        <Link href="/profiles" className={buttonVariants({ variant: "outline" })}>
          Vazgeç
        </Link>
        <Button type="submit" disabled={pending}>
          <Save /> {pending ? "Kaydediliyor..." : "Kaydet"}
        </Button>
      </div>
    </form>
  );
}
