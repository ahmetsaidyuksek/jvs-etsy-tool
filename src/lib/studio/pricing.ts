// Tasarim studyosu API fiyatlari (USD). Kaynaklar 2026-11-29'da okundu; fiyatlar degisebilir, karar oncesi resmi sayfaya bakin.
// Saf veri: maliyet tahmini ve "API fiyatlari" sayfasi bunu kullanir.

export const PRICES_CHECKED_AT = "2026-11-29";

export type ImageSize = "1K" | "2K" | "4K";
export const IMAGE_SIZES: readonly ImageSize[] = ["1K", "2K", "4K"];

export type ImageModelInfo = {
  id: string;
  nickname: string;
  /** Standart (anlik) fiyat, gorsel basina */
  price: Partial<Record<ImageSize, number>>;
  /** Toplu (batch) fiyat, gorsel basina; bilinmiyorsa yok */
  batch?: Partial<Record<ImageSize, number>>;
  note?: string;
  deprecated?: string;
};

/** Google Gemini gorsel modelleri (resmi fiyat sayfasi: aistudio.google.com/docs/pricing). Ucretsiz kotasi yok. */
export const IMAGE_MODELS: readonly ImageModelInfo[] = [
  { id: "gemini-nano-banana-2.1", nickname: "Nano Banana 2.1", price: { "1K": 0.0336, "2K": 0.0504, "4K": 0.113 }, batch: { "1K": 0.0168, "2K": 0.0252, "4K": 0.0567 }, note: "Önerilen: en ucuz ve 4K destekli." },
  { id: "gemini-3.1-flash-image", nickname: "Nano Banana 2", price: { "1K": 0.067, "2K": 0.101, "4K": 0.151 } },
  { id: "gemini-3.1-flash-lite-image", nickname: "Nano Banana 2 Lite", price: { "1K": 0.0336 }, batch: { "1K": 0.0168 }, note: "Yalnızca 1K; çoklu referans ve sıralı düzenlemede zayıf." },
  { id: "gemini-3-pro-image", nickname: "Nano Banana Pro", price: { "1K": 0.134, "2K": 0.134, "4K": 0.24 }, note: "En yüksek kalite, en pahalı." },
  { id: "gemini-2.5-flash-image", nickname: "Nano Banana", price: { "1K": 0.039 }, batch: { "1K": 0.0195 }, deprecated: "2027-03-15", note: "Eski; en fazla 1024 px." },
];

export type TextModelInfo = { id: string; inPerM: number; outPerM: number; freeTier: boolean; note?: string };

/** Prompt uretimi icin metin modelleri (1 milyon token basina). */
export const TEXT_MODELS: readonly TextModelInfo[] = [
  { id: "gemini-3.5-flash-lite", inPerM: 0.3, outPerM: 2.5, freeTier: true, note: "Önerilen (ücretsiz kota var)." },
  { id: "gemini-3.1-flash-lite", inPerM: 0.25, outPerM: 1.5, freeTier: true },
  { id: "gemini-2.5-flash-lite", inPerM: 0.1, outPerM: 0.4, freeTier: true, note: "En ucuz; eski seri." },
];

export const DEFAULT_IMAGE_MODEL = IMAGE_MODELS[0].id;
export const DEFAULT_TEXT_MODEL = TEXT_MODELS[0].id;

export const imageModel = (id: string): ImageModelInfo | null => IMAGE_MODELS.find((m) => m.id === id) ?? null;

/** Model bu boyutu destekliyor mu (fiyati biliniyor mu)? */
export const supportsSize = (id: string, size: ImageSize): boolean => imageModel(id)?.price[size] !== undefined;

/** Gorsel basina tahmini maliyet (bilinmeyen model/boyut icin en yakin bilinen, yoksa 0). */
export function imageCost(id: string, size: ImageSize): number {
  const m = imageModel(id);
  if (!m) return 0;
  return m.price[size] ?? m.price["2K"] ?? m.price["1K"] ?? 0;
}

/** Bir prompt metni uretiminin kaba maliyeti (yaklasik 600 giris + 1500 cikis token). */
export function promptBatchCost(textModel: string, count: number): number {
  const m = TEXT_MODELS.find((x) => x.id === textModel) ?? TEXT_MODELS[0];
  const calls = Math.max(1, Math.ceil(count / 10));
  return calls * ((600 * m.inPerM + 1500 * m.outPerM) / 1_000_000);
}

export type ToolPrice = { name: string; what: string; price: string; free: string; source: string; integrated: "yes" | "env" | "no"; note?: string };

/** Arka plan kaldirma / leke temizleme / kirpma araclari. */
export const CLEANUP_TOOLS: readonly ToolPrice[] = [
  { name: "Uygulama (yerel)", what: "Renk anahtarıyla arka plan kaldırma, leke/gürültü temizliği, boşluk kırpma, 300 ppi PNG", price: "$0", free: "Sınırsız", source: "", integrated: "yes", note: "Tarayıcıda çalışır; düz zeminde üretilen tasarımlar için yeterli." },
  { name: "remove.bg API", what: "Arka plan kaldırma (yapay zekâ)", price: "Kredi paketi ≈ $0.21–0.90 / görsel; abonelik ≈ $0.07–0.23 / görsel", free: "Ayda birkaç önizleme", source: "https://www.remove.bg/pricing", integrated: "env", note: "REMOVE_BG_API_KEY ile açılır." },
  { name: "Photoroom API", what: "Arka plan kaldırma (segment)", price: "≈ $0.02 / görsel (Basic plan; üçüncü taraf kaynak)", free: "Sandbox: 1.000 görsel", source: "https://www.photoroom.com/api/pricing", integrated: "env", note: "PHOTOROOM_API_KEY ile açılır." },
  { name: "fal.ai — Bria RMBG 2.0", what: "Arka plan kaldırma", price: "$0.018 / görsel", free: "—", source: "https://fal.ai/explore/background-remover-apis", integrated: "no" },
  { name: "fal.ai — Ideogram remove-background", what: "Arka plan kaldırma", price: "$0.01 / görsel", free: "—", source: "https://fal.ai/explore/background-remover-apis", integrated: "no" },
  { name: "BiRefNet (Apify üzerinden)", what: "Arka plan kaldırma (açık model)", price: "≈ $0.005–0.007 / görsel", free: "—", source: "https://apify.com/danitn11/birefnet-background-remover", integrated: "no" },
  { name: "Clipdrop API", what: "Arka plan kaldırma, cleanup (leke/nesne silme), upscale", price: "Özel fiyat (satışla görüşme)", free: "—", source: "https://clipdrop.co/apis", integrated: "no" },
  { name: "Gemini görsel düzenleme", what: "Leke/kusur düzeltme, yeniden renklendirme (açık/koyu/nötr varyant)", price: "Görsel üretimiyle aynı (ör. Nano Banana 2.1 2K: $0.0504)", free: "Yok", source: "https://aistudio.google.com/docs/pricing", integrated: "yes" },
];
