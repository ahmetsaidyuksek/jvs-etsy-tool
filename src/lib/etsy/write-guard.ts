// Etsy'ye YAZMA kilidi (istemci ve sunucu tarafinda kullanilabilir).
//
// Mağaza bağlandı ve mevcut ilanlara kesinlikle dokunulmamalı. Bu yüzden uygulama şu an
// Etsy'den yalnızca VERİ OKUR: ilan oluşturma/güncelleme/silme, varyasyon ve görsel
// gönderimi kapalıdır. Yükleme kodları yeniden yazılana kadar bu değer `false` kalmalıdır.
// Bilerek bir ortam değişkenine bağlanmadı: yanlışlıkla açılamasın, açmak kod değişikliği gerektirsin.
export const ETSY_WRITES_ENABLED = false as const;

export const ETSY_WRITES_DISABLED_MESSAGE =
  "Etsy'ye gönderim şu an kapalı: uygulama mağazadan yalnızca veri okuyor, ilanlarınıza dokunmuyor.";

// Yayinlama (state: "active") kilidi. Yeni ilanlar Etsy'ye YALNIZCA taslak olarak gider; aktif etmek
// (yayinlamak, $0,20 ilan ucreti) Etsy panelinden yapilir. Gelecekte bilerek acilana kadar `false` kalmali;
// istemci katmani (RealEtsyApi.request) `state: "active"` iceren her yazma istegini bu deger false iken reddeder.
export const ETSY_ALLOW_PUBLISH = false as const;

export const ETSY_PUBLISH_BLOCKED_MESSAGE =
  "Etsy'de ilan yayınlama (state: active) kapalı: yeni ilanlar yalnızca taslak olarak gönderilir.";
