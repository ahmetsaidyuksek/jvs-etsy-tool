// Etsy'ye YAZMA kilidi (istemci ve sunucu tarafinda kullanilabilir).
//
// Mağazadan içe aktarılan ilanlara yazma her zaman yasaktır (ownership.ts + Listing.origin).
// Kademeli açılış (aşama D, 2026-11-18): yalnızca uygulamanın oluşturduğu ilanlar, TASLAK olarak,
// tek tek gönderilebilir. Kapatmak için `false` yapın.
// Bilerek bir ortam değişkenine bağlanmadı: yanlışlıkla açılamasın, açmak kod değişikliği gerektirsin.
export const ETSY_WRITES_ENABLED: boolean = true;

// Toplu gönderim (ızgaradan "Seçilenleri Etsy'ye Gönder"). İlk test taslağı (CHR-0008) Etsy'de
// sorunsuz oluştuktan sonra açıldı (2026-11-18). Kapatmak için `false` yapın.
export const ETSY_BULK_PUSH_ENABLED: boolean = true;

export const ETSY_BULK_PUSH_DISABLED_MESSAGE =
  "Toplu gönderim şimdilik kapalı: önce tek bir test taslağı Etsy'de doğrulanacak. İlanları tek tek gönderebilirsiniz.";

export const ETSY_WRITES_DISABLED_MESSAGE =
  "Etsy'ye gönderim şu an kapalı: uygulama mağazadan yalnızca veri okuyor, ilanlarınıza dokunmuyor.";

// Yayinlama (state: "active") kilidi. Yeni ilanlar Etsy'ye YALNIZCA taslak olarak gider; aktif etmek
// (yayinlamak, $0,20 ilan ucreti) Etsy panelinden yapilir. Gelecekte bilerek acilana kadar `false` kalmali;
// istemci katmani (RealEtsyApi.request) `state: "active"` iceren her yazma istegini bu deger false iken reddeder.
export const ETSY_ALLOW_PUBLISH = false as const;

export const ETSY_PUBLISH_BLOCKED_MESSAGE =
  "Etsy'de ilan yayınlama (state: active) kapalı: yeni ilanlar yalnızca taslak olarak gönderilir.";
