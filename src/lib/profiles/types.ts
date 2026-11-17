// Profil tipleri ve dogrulama. Client ve server tarafinda kullanilir; "server-only" icermez.
// Girdide (profileInputSchema) fiyatlar DOLAR; DTO'da (ProfileDTO) SENT'tir.
import { z } from "zod";
import {
  MAX_MATERIALS,
  WHEN_MADE,
  WHO_MADE,
  type WhenMade,
  type WhoMade,
} from "@/lib/listing-types";

export const MAX_SIZES = 30;
export const MAX_COLORS = 70;
/** Etsy: bir ilanda en fazla 400 urun (beden x renk). */
export const MAX_PRODUCTS = 400;

export const SHADES = ["light", "dark"] as const;
export type Shade = (typeof SHADES)[number];

export const INK_TONES = ["any", "light", "dark"] as const;
export type InkTone = (typeof INK_TONES)[number];

export type SizeOption = {
  value: string;
  /** Bu bedenin kendi satis fiyati (sent); null ise baz fiyat */
  priceCents: number | null;
  /** Bu bedenin kendi uretim maliyeti (sent); null ise baz maliyet */
  costCents: number | null;
};

export type ColorOption = { value: string; shade: Shade };

export type ProfileDTO = {
  id: string;
  name: string;
  isActive: boolean;
  titleSuffix: string;
  description: string;
  /** Baz fiyat, sent */
  price: number;
  quantity: number;
  sizeName: string;
  sizes: SizeOption[];
  colorName: string;
  colors: ColorOption[];
  taxonomyId: number | null;
  shippingProfileId: string | null;
  returnPolicyId: string | null;
  readinessStateId: string | null;
  productionPartnerIds: string[];
  materials: string[];
  whoMade: WhoMade;
  whenMade: WhenMade;
  isDigital: boolean;
  baseCostCents: number | null;
  buyerShippingCents: number | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type ProfileListItemDTO = ProfileDTO & { listingCount: number };

// --- JSON okuma (veritabani string'leri) --------------------------------------

function parseArray(value: string | null | undefined): unknown[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function centsOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null;
}

export function parseSizeOptions(json: string | null | undefined): SizeOption[] {
  const out: SizeOption[] = [];
  for (const item of parseArray(json)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.value !== "string" || !o.value.trim()) continue;
    out.push({ value: o.value, priceCents: centsOrNull(o.priceCents), costCents: centsOrNull(o.costCents) });
  }
  return out;
}

export function parseColorOptions(json: string | null | undefined): ColorOption[] {
  const out: ColorOption[] = [];
  for (const item of parseArray(json)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    if (typeof o.value !== "string" || !o.value.trim()) continue;
    out.push({ value: o.value, shade: o.shade === "dark" ? "dark" : "light" });
  }
  return out;
}

// --- Dogrulama ---------------------------------------------------------------

const sizeInputSchema = z.object({
  value: z.string().trim().min(1, "Beden adı boş olamaz").max(100, "Beden adı en fazla 100 karakter"),
  /** Dolar; bos ise baz fiyat */
  price: z
    .number("Beden fiyatı sayı olmalı")
    .positive("Beden fiyatı sıfırdan büyük olmalı")
    .max(100000)
    .nullable()
    .optional(),
  /** Dolar; bos ise baz maliyet */
  cost: z.number("Beden maliyeti sayı olmalı").min(0, "Maliyet negatif olamaz").max(100000).nullable().optional(),
});

const colorInputSchema = z.object({
  value: z.string().trim().min(1, "Renk adı boş olamaz").max(100, "Renk adı en fazla 100 karakter"),
  shade: z.enum(SHADES, "Ton açık veya koyu olmalı"),
});

function hasDuplicates(values: string[]): boolean {
  return new Set(values.map((v) => v.trim().toLowerCase())).size !== values.length;
}

export const profileInputSchema = z
  .object({
    name: z.string().trim().min(1, "Profil adı gerekli").max(80, "Profil adı en fazla 80 karakter"),
    isActive: z.boolean().default(true),
    titleSuffix: z.string().trim().min(1, "Başlık eki gerekli").max(100, "Başlık eki en fazla 100 karakter"),
    description: z.string().trim().min(1, "Açıklama gerekli").max(13000, "Açıklama en fazla 13000 karakter"),
    price: z.number("Baz fiyat gerekli").positive("Baz fiyat sıfırdan büyük olmalı").max(100000, "Baz fiyat çok yüksek"),
    quantity: z
      .number()
      .int("Adet tam sayı olmalı")
      .min(0, "Adet 0 ile 999 arasında olmalı")
      .max(999, "Adet 0 ile 999 arasında olmalı")
      .default(999),
    sizeName: z.string().trim().min(1, "Beden özelliği adı gerekli").max(40).default("Size"),
    sizes: z
      .array(sizeInputSchema)
      .max(MAX_SIZES, `En fazla ${MAX_SIZES} beden eklenebilir`)
      .refine((rows) => !hasDuplicates(rows.map((r) => r.value)), "Beden adları benzersiz olmalı")
      .default([]),
    colorName: z.string().trim().min(1, "Renk özelliği adı gerekli").max(40).default("Color"),
    colors: z
      .array(colorInputSchema)
      .max(MAX_COLORS, `En fazla ${MAX_COLORS} renk eklenebilir`)
      .refine((rows) => !hasDuplicates(rows.map((r) => r.value)), "Renk adları benzersiz olmalı")
      .default([]),
    taxonomyId: z.number().int().positive("Kategori ID pozitif tam sayı olmalı").nullable().optional(),
    shippingProfileId: z.string().trim().min(1).nullable().optional(),
    returnPolicyId: z.string().trim().min(1).nullable().optional(),
    readinessStateId: z.string().trim().min(1).nullable().optional(),
    productionPartnerIds: z.array(z.string().trim().min(1)).max(20).default([]),
    materials: z
      .array(z.string().trim().min(1).max(45))
      .max(MAX_MATERIALS, `En fazla ${MAX_MATERIALS} malzeme eklenebilir`)
      .default([]),
    whoMade: z.enum(WHO_MADE, "Geçersiz 'kim yaptı' değeri").default("i_did"),
    whenMade: z.enum(WHEN_MADE, "Geçersiz 'ne zaman yapıldı' değeri").default("made_to_order"),
    isDigital: z.boolean().default(false),
    baseCost: z.number("Baz maliyet sayı olmalı").min(0, "Baz maliyet negatif olamaz").max(100000).nullable().optional(),
    buyerShipping: z
      .number("Kargo ücreti sayı olmalı")
      .min(0, "Kargo ücreti negatif olamaz")
      .max(100000)
      .nullable()
      .optional(),
    notes: z.string().trim().max(2000, "Not en fazla 2000 karakter").nullable().optional(),
  })
  .refine((p) => p.sizes.length === 0 || p.colors.length === 0 || p.sizes.length * p.colors.length <= MAX_PRODUCTS, {
    message: `Beden × renk sayısı en fazla ${MAX_PRODUCTS} olabilir (Etsy sınırı)`,
    path: ["colors"],
  });

/** Dolar cinsinden ham girdi (varsayilanlar uygulanmadan). */
export type ProfileInput = z.input<typeof profileInputSchema>;
export type ParsedProfileInput = z.output<typeof profileInputSchema>;
