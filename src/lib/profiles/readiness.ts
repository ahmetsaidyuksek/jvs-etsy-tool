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
    { key: "description", label: "Açıklama yazılmış", ok: input.description.trim().length > 0, hint: "Açıklama alanını doldurun." },
    {
      key: "taxonomy",
      label: "Kategori seçilmiş",
      ok: Boolean(taxonomy),
      hint: "Etsy Ayarları'ndan kategori seçin veya Ayarlar'da varsayılan belirleyin.",
    },
    ...(generic
      ? [
          {
            key: "variations",
            label: "En az 1 varyasyon, her birinde en az 1 değer",
            ok: generic.length >= 1 && generic.every((c) => c >= 1),
            hint: "Varyasyonlar bölümüne en az bir varyasyon ve değer ekleyin.",
          },
        ]
      : [
          {
            key: "sizes",
            label: "En az 1 beden",
            ok: input.sizeCount >= 1,
            hint: "Bedenler bölümüne en az bir beden ekleyin.",
          },
          {
            key: "colors",
            label: "En az 1 renk",
            ok: input.colorCount >= 1,
            hint: "Renkler bölümüne en az bir renk ekleyin.",
          },
        ]),
    {
      key: "limit",
      label: `${generic ? "Varyasyon kombinasyonları" : "Beden × renk"} ≤ ${cap} (${count} ürün)`,
      ok: count <= cap,
      vars: { count, cap, note: generic && generic.length >= 3 && cap === MAX_PRODUCTS ? 1 : 0 },
      hint: `Etsy bu ilanda en fazla ${cap} ürüne izin verir; varyasyon değerlerini azaltın.${generic && generic.length >= 3 && cap === MAX_PRODUCTS ? " (Fiyat tüm varyasyonlara göre değişiyorsa sınır 400'dür; tek varyasyona göre değişirse 2500.)" : ""}`,
    },
    {
      key: "prices",
      label: "Tüm fiyatlar $0.20 – $50,000 aralığında",
      ok: validatePriceCents(input.basePriceCents) == null && input.cellPricesCents.every((p) => validatePriceCents(p) == null),
      hint: "Baz fiyatı ve hücre fiyatlarını kontrol edin (Etsy: en az $0.20, en fazla $50,000).",
    },
    {
      key: "personalization",
      label: "Kişiselleştirme geçerli",
      ok: personalization.success,
      hint: personalization.success ? undefined : personalization.error.issues[0]?.message,
    },
  ];

  if (!input.isDigital) {
    items.push(
      {
        key: "shipping",
        label: "Kargo profili seçilmiş",
        ok: Boolean(shipping),
        hint: "Kargo profili seçin veya Ayarlar'da varsayılan belirleyin.",
      },
      {
        key: "returns",
        label: "İade politikası seçilmiş",
        ok: Boolean(returns),
        hint: "İade politikası seçin veya Ayarlar'da varsayılan belirleyin.",
      },
      {
        key: "processing",
        label: "Hazırlık süresi seçilmiş",
        ok: Boolean(processing),
        hint: "Hazırlık süresi (processing profile) seçin veya Ayarlar'da varsayılan belirleyin.",
      },
    );
  }

  items.push({
    key: "tags",
    label: input.tagCount > 0 ? `${input.tagCount} varsayılan etiket` : "Varsayılan etiket (isteğe bağlı)",
    ok: input.tagCount > 0,
    optional: true,
    vars: { count: input.tagCount },
    hint: "Etiketler sonradan yapay zekâ etiketleriyle birleştirilir; boş bırakılabilir.",
  });

  if (input.media) items.push(...mediaReadiness(input.media));

  if (input.missingRequiredAttributes && input.missingRequiredAttributes.length > 0) {
    items.push({
      key: "attributes",
      label: `Zorunlu kategori özellikleri eksik: ${input.missingRequiredAttributes.join(", ")}`,
      ok: false,
      vars: { names: input.missingRequiredAttributes.join(", ") },
      hint: "Kategori özellikleri bölümünden seçin.",
    });
  }
  return items;
}

function mediaReadiness(m: ReadinessMedia): ReadinessItem[] {
  const items: ReadinessItem[] = [];
  const covered = new Set(m.mockups.map((x) => x.colorValue));
  const missing = m.colors.filter((c) => !covered.has(c));
  if (m.colors.length > 0 && missing.length === 0) {
    items.push({ key: "mockups", label: "Her renk için en az 1 boş mockup", ok: true });
  } else if (m.colors.length === 0) {
    items.push({ key: "mockups", label: "Her renk için en az 1 boş mockup", ok: false, hint: "Bir varyasyonu \"renk varyasyonu\" olarak işaretleyip renk ekleyin, sonra her renk için boş mockup yükleyin." });
  } else {
    for (const c of missing) {
      items.push({
        key: `mockup-${c}`,
        label: `"${c}" için boş mockup yok`,
        ok: false,
        vars: { color: c },
        hint: "Görseller bölümünden bu renge ait boş bir mockup yükleyin.",
      });
    }
  }
  const noBoxes = m.mockups.filter((x) => x.printAreaCount === 0).length;
  items.push({
    key: "print-areas",
    label: m.mockups.length === 0 ? "Boş mockup'larda baskı kutusu var" : noBoxes === 0 ? "Boş mockup'larda baskı kutusu var" : `${noBoxes} boş mockup'ta baskı kutusu yok`,
    ok: m.mockups.length > 0 && noBoxes === 0,
    vars: { count: noBoxes, empty: m.mockups.length === 0 ? 1 : 0 },
    hint: m.mockups.length === 0 ? "Mockup yükleyip baskı alanı kutularını çizin." : "Mockup'a tıklayıp baskı alanı kutusu çizin.",
  });
  items.push({
    key: "image-total",
    label: `Görsel toplamı ≤ ${MAX_LISTING_IMAGES} (${m.photoCount} sabit fotoğraf + en az 1 mockup)`,
    ok: m.photoCount + 1 <= MAX_LISTING_IMAGES && m.mockups.length >= 1,
    vars: { photos: m.photoCount, max: MAX_LISTING_IMAGES, empty: m.mockups.length === 0 ? 1 : 0 },
    hint:
      m.mockups.length === 0
        ? "En az 1 boş mockup yükleyin."
        : `Etsy ilan başına ${MAX_LISTING_IMAGES} görsele izin verir; sabit fotoğrafları azaltın.`,
  });
  items.push({
    key: "video",
    label: !m.hasVideo ? "Video yok (isteğe bağlı; Etsy 5–15 sn ister)" : "Video 5–15 sn",
    ok: !m.hasVideo || isVideoDurationOk(m.videoDurationSec),
    optional: !m.hasVideo,
    hint: "Videoyu 5–15 saniye arasında olacak şekilde yeniden yükleyin.",
  });
  return items;
}

/** Zorunlu (optional olmayan) maddelerin hepsi yesil mi. */
export function isReady(items: ReadinessItem[]): boolean {
  return items.every((i) => i.ok || i.optional);
}
