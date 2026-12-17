// Etsy'ye YAZMA kilidi (istemci ve sunucu tarafinda kullanilabilir).
//
// Mağazadan içe aktarılan ilanlara yazma her zaman yasaktır (ownership.ts + Listing.origin).
// Tarayıcıya yalnızca düğmelerin durumu aktarılır. Sunucu kendi ortamını denetler.
export function permitsShopWrites(environment: string | undefined, branch: string | undefined) {
  return environment === "production" && branch === "main";
}

export const ETSY_WRITES_ENABLED: boolean = typeof window === "undefined"
  ? !process.env.NODE_TEST_CONTEXT && permitsShopWrites(process.env.VERCEL_ENV, process.env.VERCEL_GIT_COMMIT_REF)
  : process.env.NEXT_PUBLIC_ETSY_WRITE_UI === "enabled";

// Toplu gönderim de aynı ortam kısıtına tabidir.
export const ETSY_BULK_PUSH_ENABLED: boolean = ETSY_WRITES_ENABLED;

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
