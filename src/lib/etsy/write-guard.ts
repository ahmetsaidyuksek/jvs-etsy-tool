// Etsy'ye YAZMA kilidi (istemci ve sunucu tarafinda kullanilabilir).
//
// Mağaza bağlandı ve mevcut ilanlara kesinlikle dokunulmamalı. Bu yüzden uygulama şu an
// Etsy'den yalnızca VERİ OKUR: ilan oluşturma/güncelleme/silme, varyasyon ve görsel
// gönderimi kapalıdır. Yükleme kodları yeniden yazılana kadar bu değer `false` kalmalıdır.
// Bilerek bir ortam değişkenine bağlanmadı: yanlışlıkla açılamasın, açmak kod değişikliği gerektirsin.
export const ETSY_WRITES_ENABLED = false as const;

export const ETSY_WRITES_DISABLED_MESSAGE =
  "Etsy'ye gönderim şu an kapalı: uygulama mağazadan yalnızca veri okuyor, ilanlarınıza dokunmuyor.";
