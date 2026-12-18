// "Etsy'ye hazirlik" kontrol listesi. Saf fonksiyon; formda canli, sunucuda da kullanilabilir.
import { MAX_PRODUCTS } from "./types";
import { validatePriceCents } from "@/lib/etsy/limits";
import { productCount } from "./matrix";
import { MAX_LISTING_IMAGES, isVideoDurationOk } from "@/lib/profile-media/types";
import { personalizationConfigSchema, type PersonalizationConfigInput } from "@/lib/personalization";

export type ReadinessInput = {
  description: string;
  basePriceCents: number | null;
  taxonomyId: number | null;
  shippingProfileId: string;
  returnPolicyId: string;
  readinessStateId: string;
  isDigital: boolean;
  sizeCount: number;
  colorCount: number;
  /**
   * GENEL model: her varyasyonun deger sayisi (1-3). Verilirse beden/renk maddeleri yerine genel varyasyon maddesi gosterilir
   * ve urun siniri `productCap` ile (3 varyasyonda 2500, fiyat tum varyasyonlara bagliysa 400) denetlenir.
   */
  variationCounts?: number[];
  /** Urun siniri (yoksa 400) */
  productCap?: number;
  /** Tum hucrelerin etkin fiyatlari (sent) */
  cellPricesCents: number[];
  personalization: PersonalizationConfigInput;
  tagCount: number;
  /** Etsy zorunlu kategori ozelliklerinden doldurulmayanlar (biliniyorsa) */
  missingRequiredAttributes: string[] | null;
  /** Profil medyasi (yalnizca yuklenmis dosyalar sayilir); verilmezse medya maddeleri eklenmez */
  media?: ReadinessMedia;
};

export type ReadinessMedia = {
  /** Profildeki (adli) renk adlari */
  colors: string[];
  /** Yuklenmis bos mockup'lar */
  mockups: { colorValue: string; printAreaCount: number }[];
  /** Yuklenmis sabit fotograf sayisi */
  photoCount: number;
  /** Yuklenmis videonun suresi (sn); video yoksa null */
  videoDurationSec: number | null;
  hasVideo: boolean;
};

export type ReadinessDefaults = {
  taxonomyId: number | null;
  shippingProfileId: string | null;
  returnPolicyId: string | null;
  readinessStateId: string | null;
};

export type ReadinessItem = {
  key: string;
  label: string;
  ok: boolean;
  /** Kirmizi ise ne yapilmali */
  hint?: string;
  /** Zorunlu degil; yalnizca oneri (sari) */
  optional?: boolean;
  /** Cevrilmis metin icin degiskenler (sayi, renk adi...) */
  vars?: Record<string, string | number>;
};

export function computeReadiness(input: ReadinessInput, defaults: ReadinessDefaults): ReadinessItem[] {
  const taxonomy = input.taxonomyId ?? defaults.taxonomyId;
  const shipping = input.shippingProfileId.trim() || defaults.shippingProfileId;
  const returns = input.returnPolicyId.trim() || defaults.returnPolicyId;
  const processing = input.readinessStateId.trim() || defaults.readinessStateId;
  const generic = input.variationCounts;
  const cap = input.productCap ?? MAX_PRODUCTS;
  const count = generic ? generic.reduce((n, c) => n * Math.max(c, 1), 1) : productCount(input.sizeCount, input.colorCount);
  const personalization = personalizationConfigSchema.safeParse(input.personalization);

  const items: ReadinessItem[] = [
    { key: "description", label: "Description written", ok: input.description.trim().length > 0, hint: "Fill in the description." },
    {
      key: "taxonomy",
      label: "Category selected",
      ok: Boolean(taxonomy),
      hint: "Select a category in Etsy settings or set a default in Settings.",
    },
    ...(generic
      ? [
          {
            key: "variations",
            label: "At least 1 variation, each with at least 1 value",
            ok: generic.length >= 1 && generic.every((c) => c >= 1),
            hint: "Add at least one variation with a value.",
          },
        ]
      : [
          {
            key: "sizes",
            label: "En az 1 beden",
            ok: input.sizeCount >= 1,
            hint: "Add at least one size.",
          },
          {
            key: "colors",
            label: "En az 1 renk",
            ok: input.colorCount >= 1,
            hint: "Add at least one color.",
          },
        ]),
    {
      key: "limit",
      label: `${generic ? "Variation combinations" : "Size × color"} ≤ ${cap} (${count} products)`,
      ok: count <= cap,
      vars: { count, cap, note: generic && generic.length >= 3 && cap === MAX_PRODUCTS ? 1 : 0 },
      hint: `Etsy allows up to ${cap} products for this listing. Reduce variation values.${generic && generic.length >= 3 && cap === MAX_PRODUCTS ? " (The limit is 400 for all variations or 2500 for one.)" : ""}`,
    },
    {
      key: "prices",
      label: "All prices between $0.20 and $50,000",
      ok: validatePriceCents(input.basePriceCents) == null && input.cellPricesCents.every((p) => validatePriceCents(p) == null),
      hint: "Check the base price and cell prices (Etsy: at least $0.20, at most $50,000).",
    },
    {
      key: "personalization",
      label: "Personalization is valid",
      ok: personalization.success,
      hint: personalization.success ? undefined : personalization.error.issues[0]?.message,
    },
  ];

  if (!input.isDigital) {
    items.push(
      {
        key: "shipping",
        label: "Shipping profile selected",
        ok: Boolean(shipping),
        hint: "Choose a shipping profile or set a default in Settings.",
      },
      {
        key: "returns",
        label: "Return policy selected",
        ok: Boolean(returns),
        hint: "Choose a return policy or set a default in Settings.",
      },
      {
        key: "processing",
        label: "Processing time selected",
        ok: Boolean(processing),
        hint: "Choose a processing time (processing profile) or set a default in Settings.",
      },
    );
  }

  items.push({
    key: "tags",
    label: input.tagCount > 0 ? `${input.tagCount} default tags` : "Default tags (optional)",
    ok: input.tagCount > 0,
    optional: true,
    vars: { count: input.tagCount },
    hint: "Tags are later merged with AI tags; you can leave this empty.",
  });

  if (input.media) items.push(...mediaReadiness(input.media));

  if (input.missingRequiredAttributes && input.missingRequiredAttributes.length > 0) {
    items.push({
      key: "attributes",
      label: `Missing required category attributes: ${input.missingRequiredAttributes.join(", ")}`,
      ok: false,
      vars: { names: input.missingRequiredAttributes.join(", ") },
      hint: "Choose them under Category attributes.",
    });
  }
  return items;
}

function mediaReadiness(m: ReadinessMedia): ReadinessItem[] {
  const items: ReadinessItem[] = [];
  const covered = new Set(m.mockups.map((x) => x.colorValue));
  const missing = m.colors.filter((c) => !covered.has(c));
  if (m.colors.length > 0 && missing.length === 0) {
    items.push({ key: "mockups", label: "At least one blank mockup per color", ok: true });
  } else if (m.colors.length === 0) {
    items.push({ key: "mockups", label: "At least one blank mockup per color", ok: false, hint: "Mark a color variation, add colors and upload a blank mockup for each color." });
  } else {
    for (const c of missing) {
      items.push({
        key: `mockup-${c}`,
        label: `No blank mockup for "${c}"`,
        ok: false,
        vars: { color: c },
        hint: "Upload a blank mockup for this color in Images.",
      });
    }
  }
  const noBoxes = m.mockups.filter((x) => x.printAreaCount === 0).length;
  items.push({
    key: "print-areas",
    label: m.mockups.length === 0 ? "Blank mockups have print areas" : noBoxes === 0 ? "Blank mockups have print areas" : `${noBoxes} blank mockups lack print areas`,
    ok: m.mockups.length > 0 && noBoxes === 0,
    vars: { count: noBoxes, empty: m.mockups.length === 0 ? 1 : 0 },
    hint: m.mockups.length === 0 ? "Upload a mockup and draw the print-area boxes." : "Click the mockup and draw a print-area box.",
  });
  items.push({
    key: "image-total",
    label: `Total images ≤ ${MAX_LISTING_IMAGES} (${m.photoCount} fixed photos plus at least one mockup)`,
    ok: m.photoCount + 1 <= MAX_LISTING_IMAGES && m.mockups.length >= 1,
    vars: { photos: m.photoCount, max: MAX_LISTING_IMAGES, empty: m.mockups.length === 0 ? 1 : 0 },
    hint:
      m.mockups.length === 0
        ? "Upload at least one blank mockup."
        : `Etsy allows ${MAX_LISTING_IMAGES} images per listing. Remove some fixed photos.`,
  });
  items.push({
    key: "video",
    label: !m.hasVideo ? "No video (optional; Etsy wants 5–15 s)" : "Video 5–15 s",
    ok: !m.hasVideo || isVideoDurationOk(m.videoDurationSec),
    optional: !m.hasVideo,
    hint: "Re-upload the video so that it is between 5 and 15 seconds long.",
  });
  return items;
}

/** Zorunlu (optional olmayan) maddelerin hepsi yesil mi. */
export function isReady(items: ReadinessItem[]): boolean {
  return items.every((i) => i.ok || i.optional);
}
