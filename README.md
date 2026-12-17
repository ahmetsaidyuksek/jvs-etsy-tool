# Etsy-Tool

Etsy mağazanızdaki ilanları tek bir panelden yönetmek için geliştirilmiş bir Next.js uygulaması. Tasarımları Google Drive'a yükler, ürün profilleriyle (beden, renk, fiyat, Etsy ayarları) birleştirip tarayıcıda mockup üretir ve ilanları Etsy'ye **taslak** olarak gönderir.

- Özellik listesi: [features.md](features.md)
- Adım adım kullanım: [how-to-use.md](how-to-use.md)
- [Geliştirme, staging ve sürüm yayınlama](RELEASE.md)

Bu dosya kurulumu ve teknik ayrıntıları anlatır.

Teknolojiler: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui.

## Kurulum

Node.js 24 ve npm kullanın. İlk kurulumda npm ci çalıştırın. .env dosyası yoksa .env.example dosyasını .env adıyla kopyalayın. APP_PASSWORD ve SESSION_SECRET için ayrı rastgele değerler üretin. Mevcut bir .env dosyasının üzerine yazmayın.

~~~powershell
npm.cmd ci
npm.cmd run db:deploy
npm.cmd run dev
~~~

[Paneli açın](http://localhost:3000) ve APP_PASSWORD ile giriş yapın. Yerel veritabanı boş başlar. Etsy ve Google bağlantıları için aşağıdaki kurulum bölümlerine bakın.

## Vercel dağıtımı

1. etsy-tool adlı Next.js projesini bu klasörün kökünden yapılandırın. Kurulum komutu npm ci, derleme komutu npm run build. Prisma istemcisi otomatik oluşturulur.
2. Production ortamına DATABASE_URL (libsql), TURSO_AUTH_TOKEN, APP_PASSWORD, SESSION_SECRET ve CRON_SECRET ekleyin. Önizlemeler için ayrı bir test veritabanı ve ayrı anahtarlar kullanın. Yerel .env ve dev.db dosyalarını yüklemeyin.
3. İlk dağıtımdan önce aşağıdaki Turso kurulumunu tamamlayın. Derleme veritabanına migration uygulamaz. Mevcut şifreli veriler kullanılacaksa aynı SESSION_SECRET gerekir.
4. Bu belgede etsy-tool.example.com örnektir. Etsy ve Google için gerçek alan adını ve ilgili /api/etsy/callback veya /api/google/callback yolunu hem sağlayıcıya hem Vercel ortam değişkenlerine kaydedin.
5. Giriş sayfasını, paneli ve bağlantı ayarlarını kontrol edin. vercel.json günlük çöp temizliğini ve haftalık Drive yedeğini tanımlar.

## Geliştirme kontrolleri

~~~powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
~~~

## Veritabanı

Veritabanı katmanı Prisma ORM ile yazılmıştır. Yerelde SQLite (`file:./dev.db`), üretimde Turso (libSQL) kullanılır. İkisi de aynı kod yolunu kullanır: Prisma + `@prisma/adapter-libsql`. Şema `prisma/schema.prisma` dosyasındadır, Prisma 7 yapılandırması `prisma.config.ts` içindedir. Prisma istemcisi `src/generated/prisma` altına üretilir ve git'e eklenmez.

### Yerel kurulum

```bash
npm run db:deploy      # yerel şemaya mevcut migration dosyalarını uygular
npm run db:migrate     # şema değişikliği için yeni migration oluşturur
npm run db:studio      # veritabanını tarayıcıda inceler
npm run db:reset       # veritabanını sıfırlar, migrasyonları yeniden uygular
```

Yerel veritabanı dosyası proje kökünde `dev.db` olarak oluşur ve git'e eklenmez.

### Turso (üretim) kurulumu

1. Turso CLI ile veritabanı oluşturun:

   ```bash
   turso db create etsy-tool
   turso db show etsy-tool --url          # libsql://... adresini verir
   turso db tokens create etsy-tool       # TURSO_AUTH_TOKEN değeri
   ```

2. Vercel projesinin ortam değişkenlerine ekleyin:
   - `DATABASE_URL` = `libsql://...turso.io` adresi
   - `TURSO_AUTH_TOKEN` = yukarıdaki token

3. Şemayı Turso'ya uygulayın. Prisma'nın Turso'ya doğrudan migrasyon komutu yoktur; bunun için `scripts/turso-migrate.mjs` betiği vardır. `prisma/migrations` klasöründeki migration'ları sırayla uygular, uygulananları `_app_migrations` tablosunda tutar ve tekrar çalıştırıldığında sadece yenileri uygular (PowerShell):

   ```powershell
   $env:DATABASE_URL="libsql://..."; $env:TURSO_AUTH_TOKEN="..."; npm.cmd run db:migrate:turso
   ```

   Yeni bir şema değişikliğinde: önce yerelde `npm run db:migrate` ile migration oluşturun, sonra aynı komutu Turso için tekrar çalıştırın.

   **Yeniden yapılanma dalı (F1–F8) ile gelen migration'lar** — Turso'ya uygulamayı unutmayın (komut yalnızca yenileri uygular):

   | Migration | Ekledikleri |
   | --- | --- |
   | `20261203000000_sync_runs` | `SyncRun`: Sağlık ve senkron sayfasının son çalışma / gece kontrolü kayıtları |
   | `20261204000000_print_center` | Baskı merkezi ve stok: `BlankProduct`, `BlankStock`, `StockMovement`, `ProfileStockRule` |
   | `20261205000000_performance_seo_translations` | `ListingStatSnapshot` (günlük görüntülenme/favori), `ProfileTranslation`, `ListingTranslation` |

## Giriş

Uygulama tek kullanıcılı, şifre korumalıdır. İki ortam değişkeni gerekir:

- `APP_PASSWORD`: giriş şifresi
- `SESSION_SECRET`: oturum çerezini imzalamak için en az 32 karakterlik rastgele değer

Secret üretmek için:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

İkisini de `.env` dosyasına yazın. Vercel'de aynı değişkenleri proje ayarlarındaki Environment Variables bölümüne de ekleyin. Biri eksikse (veya `SESSION_SECRET` 32 karakterden kısaysa) kimse giriş yapamaz ve giriş sayfasında yapılandırma hatası görünür. Oturum 30 gün geçerlidir.

## Admin paneli

`/admin` adresinde, sitede hiçbir yerden bağlantı verilmeyen basit bir veritabanı yöneticisi vardır (arama motorlarına kapalıdır). Tabloları listeler, satırları arar/sıralar, düzenler ve siler; serbest SQL yoktur.

- `ADMIN_PASSWORD` ortam değişkeni gerekir (en az 12 karakter). Ana giriş şifresinden (`APP_PASSWORD`) ve ana oturumdan bağımsızdır; eksik veya kısaysa kimse giriş yapamaz. Vercel'de Environment Variables'a da ekleyin.
- Oturum 8 saat geçerlidir (`admin_session` çerezi, httpOnly, sameSite=strict) ve `SESSION_SECRET` ile imzalanır; `ADMIN_PASSWORD` değişirse açık oturumlar düşer.
- `token`, `secret`, `password`, `api key` gibi adlı sütunlar maskelidir; değer yalnızca "göster" tıklamasıyla sunucudan istenir.
- Tablolar Prisma şemasından otomatik çıkarılır; yeni model eklenince listeye kendiliğinden gelir. Silme işlemi şemadaki cascade/restrict kurallarını izler.

## Veritabanı yedeği

- **İndirme**: `/admin` ana sayfasında **Yedeği indir (JSON)** (`/admin/backup`, yalnızca admin çerezi). `etsy-yedek-YYYY-AA-GG-SSdd.json` (UTC) dosyası biçim sürümü, oluşturma zamanı, migration listesi (`_app_migrations`, yoksa `prisma/migrations` klasör adları) ve **tüm tabloların tüm satırlarını** içerir (tarihler ISO, bayt alanları base64; her tablo için alan türleri de yazılıdır). Dosya **Etsy/Google jetonlarını içerir**: gizli tutun, paylaşmayın.
- **Haftalık Drive yedeği**: `vercel.json` cron'u `/api/cron/backup` her **Pazartesi 04:00 UTC** çalışır (`CRON_SECRET` Bearer doğrulaması; `maxDuration = 60`). Aynı JSON gzip'lenir, **AES-256-GCM** ile şifrelenir (anahtar `SESSION_SECRET`'ten HKDF-SHA256, etiket `backup-v1`) ve Drive'da ana klasör altındaki **Yedekler** klasörüne `etsy-yedek-...json.gz.enc` olarak yüklenir. Son **8** yedek tutulur, fazlası Drive çöpüne taşınır. Drive bağlı değilse cron uyarı kaydı yazar ve 200 döner. `/admin`'de **Şimdi Drive'a yedekle** düğmesi ve son yedek zamanı vardır; sonuçlar Günlük'te "Yedek" kategorisindedir.
- **Şifre çözme**: `SESSION_SECRET=... node scripts/decrypt-backup.mjs etsy-yedek-2026-11-23-0400.json.gz.enc` aynı ada `.json` yazar. Dosya biçimi: `EBK1` (4) + sürüm (1) + iv (12) + tag (16) + şifreli gzip. **`SESSION_SECRET`'i değiştirirseniz eski Drive yedekleri çözülemez**; eski değeri saklayın.

## Etsy Bağlantısı

### 1. Etsy uygulaması oluşturma
1. [etsy.com/developers](https://www.etsy.com/developers) adresinden "Create a new app" ile bir uygulama oluşturun.
2. Uygulamanın **Callback URL** alanına şunu ekleyin: `http://localhost:3000/api/etsy/callback` (canlı ortamda kendi alan adınız).
3. Uygulama onaylandığında **Keystring** ve **Shared Secret** değerlerini alın.

### 2. Ortam değişkenleri (`.env`)
| Değişken | Açıklama |
| --- | --- |
| `ETSY_API_KEY` | Uygulamanın keystring değeri |
| `ETSY_SHARED_SECRET` | Uygulamanın shared secret değeri |
| `ETSY_REDIRECT_URI` | Etsy'ye kaydettiğiniz callback URL'si (birebir aynı olmalı) |
| `SESSION_SECRET` | Etsy token'larını AES-256-GCM ile şifrelemek için de kullanılır; değiştirirseniz Etsy'ye yeniden bağlanmanız gerekir |

### 3. `x-api-key` başlığı biçimi
Etsy, API anahtarının `x-api-key: <keystring>:<shared_secret>` biçiminde gönderilmesini istiyor. Bu biçim `src/lib/etsy/client.ts` içindeki `buildApiKeyHeader()` fonksiyonunda tek yerde tanımlıdır. Etsy dokümantasyonu farklı bir biçim isterse yalnızca bu fonksiyonu değiştirin.

### 4. Bağlanma
1. `.env` içine Etsy anahtarlarını girin ve uygulamayı yeniden başlatın.
2. Giriş yapın, **Ayarlar > Etsy Bağlantısı > Etsy'ye Bağlan** düğmesine tıklayın ve Etsy'de izinleri onaylayın (OAuth 2.0 + PKCE).
3. Ayarlar sayfasına dönünce mağaza adınız ve token süresi görünür. "Bağlantıyı Test Et" ile doğrulayabilirsiniz.
4. "Varsayılan Listeleme Ayarları"nda kargo profili, iade politikası, hazırlık süresi, kategori vb. seçip kaydedin; bunlar ilanlar Etsy'ye gönderilirken kullanılır.
5. İsterseniz "Etsy'den İçe Aktar" ile mevcut ilanlarınızı getirin.

## Güvenlik: mağazadaki ilanlar

Uygulama, Etsy mağazanızdaki **mevcut ilan ve bölümlere asla yazmaz**. Bu birkaç katmanda zorlanır:

- **Kaynak (`origin`)**: "Etsy'den İçe Aktar" ile gelen ilanlar ve "Etsy'den eşleştir" ile gelen/eşlenen bölümler `origin = "imported"` olur ve Etsy'ye karşı **kalıcı olarak salt okunurdur**. Yalnızca uygulamanın kendi oluşturduğu kayıtlar (`origin = "app"`, `etsyCreatedAt` dolu) Etsy'de değiştirilebilir. Migration `20261119000000_import_origin` bugün var olan tüm Etsy kimlikli satırları `imported` olarak işaretler.
- **Etsy kimliği sunucu-sahiplidir**: `etsyListingId` / `etsySectionId` hiçbir form, toplu düzenleme ya da içe aktarma sütunundan yazılamaz; yalnızca Etsy'de ilan/bölüm oluşturan kod (`recordEtsyListingCreated`, `recordEtsySectionCreated`) yazabilir.
- **Merkezi sahiplik kilidi**: `src/lib/etsy/client.ts` içindeki her yazma isteği (POST/PUT/PATCH/DELETE), ağa çıkmadan önce hedef ilan/bölümün uygulamaya ait olup olmadığını denetler (`src/lib/etsy/ownership.ts`). Mağaza düzeyinde *oluşturma* serbesttir; tanınmayan yazma yolları reddedilir. Bu kilit, genel yazma kilidinin (`write-guard.ts`) **altında** çalışır; ikisi birlikte geçerlidir.
- **Taslak zorunluluğu**: `state: "active"` içeren her yazma isteği reddedilir (`ETSY_ALLOW_PUBLISH = false`). Yeni ilanlar Etsy'ye yalnızca taslak olarak gider.
- **Arayüz**: içe aktarılan ilanlar "Mağazadan içe aktarıldı — salt okunur" olarak gösterilir; düzenlenemez, toplu kayda/toplu değişikliğe/Etsy gönderimine girmez. "Uygulamadan kaldır" yalnızca uygulamadaki kaydı siler, Etsy'ye dokunmaz. İçe aktarılan bölümlerin yeniden adlandırılması/silinmesi de yalnızca yereldir. İlanlar sayfasında (Liste ve Tablo görünümlerinde) "Kaynak" filtresi vardır.

## Silinenler (çöp kutusu)

Arayüzden silinen **her şey** (bölüm, SKU, tasarım, ilan, üretilen mockup, profil, profil görseli/videosu, boş mockup) 30 gün boyunca `/silinenler` sayfasında tutulur ve tek tıkla geri yüklenir.

- **Silme akışı**: her silme önce bir önizleme penceresi açar (SKU / tasarım / dosya / ilan / Etsy taslağı / Drive öğesi sayıları, etkilenen ilanların listesi). Büyük silmelerde (herhangi bir bölüm silme ya da 10+ öğe) düğme, bölüm adı veya `SIL` yazılana kadar kapalıdır. Sunucu her silmede oturumu, sahipliği ve güncel sayıları yeniden doğrular.
- **Ne olur**: satırlar `TrashEntry` tablosuna bir anlık görüntü (snapshot) olarak yazılıp veritabanından silinir; Drive dosyaları/klasörleri **Drive çöpüne** taşınır (kalıcı silinmez). Silinen SKU'nun numarası boşalır ve bölümdeki bir sonraki yeni SKU'ya verilir; geri yüklemede numara doluysa SKU ilk boş numarayı alır.
- **Tasarım silme** artık ilanı olan SKU'da da çalışır: kalan tasarımlar 1..N yeniden numaralanır, ilgili uygulama ilanlarının "Design" listesi kısalır, silinen tasarımın mockup görselleri ilanlardan çıkar ve yayındaki ilan "dirty" olur. İçe aktarılmış ilanlara dokunulmaz. SKU'nun son tasarımı silinirse işlem SKU silmeye dönüşür. Geri yüklenen tasarım SKU'nun **sonuna** (yeni numarayla) eklenir.
- **SKU / bölüm silme** ilanı olsa da çalışır: uygulama ilanları (görsel ve varyasyonlarıyla) silinir, içe aktarılmış ilanların bağlantısı (SKU/bölüm) kopar ve geri yüklemede yeniden kurulur. İçe aktarılmış bölümler yalnızca yerelde silinir; Etsy'deki bölüm hiçbir zaman silinmez.
- **Etsy'deki taslaklar**: önizlemede, Etsy'de ilana bağlı uygulama ilanı varsa **"Etsy'deki taslakları da sil"** kutusu görünür (varsayılan kapalı). İşaretlenirse her ilan için önce Etsy'den okunur ve **yalnızca durumu `draft` olan, uygulamanın kendi oluşturduğu** ilan silinir (`DELETE /listings/{id}`, sahiplik kilidinden geçer). Aktif/diğer durumdaki ilan Etsy'de silinmez ve yerel kaydı da korunur (raporlanır). İçe aktarılmış ilan Etsy'de asla silinmez. `ETSY_ALLOW_PUBLISH` kapalı kalır.
- **Geri yükleme**: satırlar FK sırasıyla tek işlemde yeniden eklenir, Drive öğeleri çöpten geri alınır. Etsy taslağı silinmiş ilan "hiç gönderilmemiş" (yerel) olarak, silinmemiş ilan eskisi gibi Etsy'ye bağlı döner. Çakışmalarda (aynı bölüm kodu, aynı SKU+profil ilanı, yeniden içe aktarılmış Etsy ilanı…) açık bir Türkçe hata verilir ve hiçbir şey yazılmaz; yalnızca ad çakışmaları ` (geri yüklendi)` sonekiyle çözülür.
- **Temizlik**: süresi dolan kayıtlar günlük Vercel Cron (`vercel.json`, `/api/cron/purge-trash`) ile silinir; sayfada ayrıca **Kalıcı sil** ve **Çöpü boşalt** vardır. Drive dosyalarına dokunulmaz (Google kendi çöpünü 30 gün sonra temizler). Cron rotası ana oturumdan muaftır ama `Authorization: Bearer $CRON_SECRET` başlığını kendisi doğrular; **`CRON_SECRET`** (en az 16 karakter) Vercel ortam değişkenlerine eklenmelidir, yoksa rota 503 döner.
- Veritabanı: `20261124000000_trash_entry` migration'ı yalnızca `TrashEntry` tablosunu ekler (Turso'ya `npm run db:migrate:turso` ile uygulayın).

## Tablo görünümü, toplu düzenleme ve içe aktarma

İlanları tek tek oluşturmak yerine **İlanlar → Tablo** görünümünü (`/listings?view=table`; eski `/bulk` adresi buraya yönlenir) kullanın. Tablo Excel benzeridir (hücre düzenleme, ok/Tab/Enter ile gezinme, Excel'den çok hücreli kopyala-yapıştır). Yeni ilanlar için ise **Liste üret** sihirbazı (`/yeni-urun`) önerilir.

### Akış
1. **Şablonu indirin**: `Dosya İçe Aktar` penceresindeki "Şablonu indir (.xlsx)" bağlantısı (`public/templates/etsy-import-sablonu.xlsx`; CSV sürümü de vardır). "Rehber" sayfasında alanların açıklaması bulunur.
2. **Doldurun ve içe aktarın**: `.xlsx` veya `.csv` (en fazla 5 MB, en fazla 2000 satır) dosyasını sürükleyin. Pencere "12 yeni, 3 güncellenecek (SKU eşleşti), 2 hatalı satır" özetini gösterir. Satırlar tabloya **kaydedilmemiş** olarak eklenir. Ayrıca Excel'den kopyaladığınız hücreleri doğrudan tabloya yapıştırabilirsiniz (satırlar gerekirse otomatik eklenir).
3. **Hataları düzeltin**: Geçersiz hücreler kırmızı görünür, üzerine gelince açıklama çıkar; araç çubuğunda hata sayısı yazar. Hatalı satırlar kaydedilmez.
4. **Toplu değişiklik uygulayın**: Satırları seçip `Toplu Değişiklik` menüsünden fiyat (sabit / yüzde / tutar, .99'a yuvarlama), adet, etiket (ekle / kaldır / değiştir), kategori, durum, kim yaptı, ne zaman yapıldı, kargo profili ve iade politikası değerlerini toplu atayın. Değişiklikler `Kaydet` denene kadar yalnızca tabloda kalır (Ctrl+S de kaydeder).
5. **Kaydedin**: `Kaydet (n)` yeni ve değişen satırları veritabanına yazar. Satır kimliği varsa o ilan güncellenir; yoksa **SKU eşleşen ilan güncellenir**; hiçbiri yoksa yeni ilan oluşturulur.
6. **Etsy'ye gönderin**: Satırları seçip `Seçilenleri Etsy'ye Gönder`'e basın. Kaydedilmemiş değişiklik varsa önce kaydetmeniz istenir. Yayınlama kapalıdır (`ETSY_ALLOW_PUBLISH = false`): yerel durum `active` olsa bile ilan Etsy'de **taslak** kalır, yayına almayı Etsy panelinden yaparsınız. Yalnızca uygulamanın oluşturduğu ilanlar gönderilebilir; içe aktarılanlar gönderime girmez. Gönderim aynı anda 2 ilanla ilerler, iptal edilebilir ve hatalı satırlar "Hatalıları tekrar dene" ile yeniden gönderilebilir.
7. **Dışa aktarın**: `Excel'e Aktar` seçili (seçim yoksa tüm) ilanları şablonla aynı başlıklara sahip bir `.xlsx` olarak indirir (`GET /api/bulk/export?ids=...`).

Kaydedilmemiş değişiklik varken sayfadan ayrılırsanız tarayıcı uyarır. `Sütunlar` menüsü isteğe bağlı sütunları gösterir/gizler (tercih tarayıcıda saklanır).

### Şablon sütunları
Bir satır = bir ilan. Başlık satırı aşağıdaki anahtarlarla (bu sırayla) yazılmalıdır; büyük/küçük harf fark etmez, tanınmayan sütunlar yok sayılır.

| Sütun | Zorunlu | Açıklama |
| --- | --- | --- |
| `sku` | evet | Eşleştirme anahtarı (en fazla 32 karakter). Aynı SKU dosyada/tabloda iki kez geçemez; veritabanında eşleşen SKU varsa o ilan güncellenir. |
| `title` | evet | En fazla 140 karakter |
| `description` | evet | Açıklama (satır sonları serbest) |
| `price` | evet | Dolar cinsinden, `24.99` veya `24,99` |
| `quantity` | hayır | 0–999 tam sayı (boşsa 1) |
| `tags` | hayır | Virgülle ayrılmış, en fazla 13 etiket, her biri en fazla 20 karakter |
| `materials` | hayır | Virgülle ayrılmış |
| `taxonomy_id` | hayır | Etsy kategori ID'si (boşsa Ayarlar'daki varsayılan) |
| `who_made` | hayır | `i_did`, `someone_else` (varsayılan), `collective` |
| `when_made` | hayır | `made_to_order` (varsayılan), `2020_2026`, `before_2000` vb. |
| `is_digital` | hayır | `TRUE` / `FALSE` (varsayılan `FALSE`) |
| `state` | hayır | `draft` (varsayılan) veya `active` (yalnızca yerel; Etsy'ye her zaman taslak gider) |
| `shipping_profile_id`, `return_policy_id` | hayır | Boşsa Ayarlar'daki varsayılan gönderim sırasında kullanılır |
| `production_partner_ids` | hayır | Virgülle ayrılmış ID'ler (boşsa varsayılan) |
| `variation_1_name`, `variation_1_values` | hayır | Örn. `Size` ve `S, M, L, XL` (en fazla 3 varyasyon) |
| `variation_1_prices` | hayır | Değerlerle aynı sırada ve sayıda fiyatlar (`24.99, 24.99, 27.99`). Ondalık virgül kullanacaksanız `;` ile ayırın (`24,99; 27,99`) |
| `variation_2_name`, `variation_2_values`, `variation_3_name`, `variation_3_values` | hayır | 2. ve 3. varyasyon (fiyatsız; Etsy en fazla 3 kabul eder). Ürün sınırı: 3 varyasyonda 2500, aksi halde 400. Fiyat yalnızca 1. varyasyonun değerine göre değişir; kombinasyon bazlı fiyat için ilan sayfası kullanılır |
| `image_1` … `image_10` | hayır | `http(s)://` görsel adresleri; sıra görsel sırasıdır |

Notlar: CSV'de ayırıcı (`,` veya `;`) ve UTF-8 BOM otomatik algılanır. Varyasyon değerleri veritabanında alfabetik sırayla tutulduğundan, kaydedip yeniden açtığınızda değerlerin sırası (ve fiyatlarla eşleşmesi korunarak) alfabetik olabilir.

## Profiller

Profil, bir ürün tipinin (ör. Comfort Colors tişört, Gildan tişört, sweatshirt, çocuk) Etsy ilanı için gereken her şeyini tutar: başlık eki, açıklama şablonu, fiyat kipi ve fiyat tablosu, bedenler, açık ve koyu renkler, sabit medya ve boş mockup'lar, kişiselleştirme, Etsy ayarları (kategori, kargo, iade, hazırlık süresi, üretim ortağı, who/when made, malzemeler) ve maliyet bilgisi. **Bölüm**'ler ve **SKU**'lar (tasarımlar) ile birleştirilerek taslak ilanlar üretilir (bkz. aşağıdaki "Bölümler ve SKU'lar" ve "Mockup" bölümleri); ilanda `profileId` / `sectionId` / `skuId` alanları tutulur.

### Profil formu (`/profiles`)

- **Genel**: ad, başlık eki (canlı önizleme: "Spooky Cat Comfort Colors T-Shirt"), İngilizce açıklama, adet, not, aktif/pasif.
- **Şablon kodları**: başlık ve açıklamada `{title}` `{sku}` `{design}` `{section}` `{designs}` `{colors}` `{sizes}` `{price}` `{min_price}` kullanılabilir; profilde boş ürün modeli (marka kataloğu) seçiliyse `{size_chart}` `{fabric}` `{brand}` `{care}` de çözülür. Kodlar Etsy'ye gönderim anında çözülür (`src/lib/sync/payload.ts` → `resolveListing`); şablon ilanda olduğu gibi saklanır, önizlemede çözülmüş hâli görünür. Açıklama en fazla 13.000 karakter olabilir.
- **Genel varyasyonlar (en fazla 3)**: profil `variationsJson` modelini kullanır (1-3 varyasyon; her biri ad + sıralı düz değer listesi, en fazla biri renk işaretli; değerdeki " / " düz metindir, grup sayılmaz). Eski kayıtlardaki grup fiyatları (`groupPrices`, `sizeGroupPrices`) okunurken, fiyat kipi onları kullanıyorsa değerlerin boş fiyat/maliyetine yazılıp atılır (`src/lib/variations/legacy-groups.ts`); etkin fiyatlar değişmez. Fiyat kipi `none` / `variation:<i>` / `all` (eski adlar: `size` = 1. varyasyon, `color` = 2., `both` = all; ilanlarda `Listing.priceVaryOn` bu eski adları saklamaya devam eder, konuma göre birebir eşleşir). Kombinasyon ayarları N'li anahtarla (`combos`). Ürün sınırı: 3 varyasyonda 2500 (fiyat tüm varyasyonlara bağlıysa 400), diğerlerinde 400. Etsy'ye `max_variations_supported=3` ile gider. Aşağıdaki Bedenler/Renkler/Fiyat maddeleri bu modelin iki eksenli (beden/renk) görünümünü anlatır.
- **İlan sayfası** aynı düzenleyiciyi kullanır (maliyet/kâr yok; değer başına adet/SKU isteğe bağlı). Depolama: `ListingVariation` satırları + `priceMatrix` (N'li anahtar, tüm kombinasyonlar) + `priceVaryOn`.
- **Bedenler**: sıralı liste, "S, M, L, XL, 2XL" gibi hızlı ekleme. Etsy'ye her beden ayrı gider.
- **Fiyat neye göre değişsin** (`priceVaryOn`): `none` / `size` / `color` / `both`. Eski kayıtlarda `null` değeri, kipin verilerden çıkarılacağı anlamına gelir. Etsy'deki `price_on_property` bu kipten üretilir; maliyet de aynı kipi izler.
- **Birleşik fiyat tablosu**: her beden × renk hücresine fiyat, maliyet ve aç/kapat (Etsy `is_enabled`) girilir. Satır ve sütun başlıkları altlarındaki hücrelere toplu yazar. Öncelik sırası: hücre > beden > renk > baz. Kipte kullanılmayan değerler silinmez, saklanır.
- **Renkler**: her renk *açık* veya *koyu* tonda. Kural: **açık mürekkepli** tasarım yalnızca **koyu** kıyafetlere, **koyu mürekkepli** tasarım yalnızca **açık** kıyafetlere basılır; "her ikisi" ise tüm renkler kullanılır. Beden × renk en fazla 400 olabilir (Etsy sınırı).
- **Etsy Ayarları**: Etsy bağlıysa seçim kutuları, bağlı değilse elle numerik ID girişi. Boş bırakılan alanlarda **Ayarlar**'daki varsayılanlar kullanılır.
- **Maliyet ve Kâr**: hücre başına satış fiyatı, maliyet, Etsy kesintisi, net kâr ve marj (%15 altı kırmızı, %30 altı sarı).
- **Kişiselleştirme**: çok tasarımlı SKU'larda "Design" açılır listesi denenir. Etsy reddederse tek bir metin sorusu kullanılır: "Design number" / "Enter the design number (1-N)".
- **Görseller** (profil kaydedildikten sonra): sabit fotoğraf ve video. **Boş mockup eşleştirme** sekmesi: renk başına kütüphane mockup'ı bağlama (seçici dialog, Otomatik eşleştir, aynı adlı öneri chip'i, ad farklıysa `ProfileMockupLink.colorValue` geçersiz kılma, yukarı/aşağı sıra, eksik renk uyarısı + rozet; sunucu eylemleri `profiles/mockup-link-actions.ts`, saf mantık `lib/mockup-library/matching.ts`). **Bağlı ilanlar** sekmesi: profilden üretilen ilanlar.
  - **Boş Mockuplar** sayfası (`/bos-mockuplar`) tüm profillerin ortak kütüphanesidir: renk listesi (ad + açık/koyu ton), yükleme satırı (Renk, Tişört türü, Cinsiyet, Tasarım yeri, Görünüm, Açıklama), süzgeçler ve düzenleme. Dosyalar Drive'da `JVS - Listing Tool / Boş Mockuplar` klasöründe, `Renk - Tişört türü - Cinsiyet - Tasarım yeri - Görünüm - Açıklama` adıyla tutulur. Profil ↔ mockup bağlantısı `ProfileMockupLink` tablosundadır; `isPrimary` = "Ana görsel" (profil + etkin renk başına en fazla bir; `setLinkPrimary`). Tişört türü ↔ beden kuralı `lib/mockup-library/garment-match.ts` (saf; `getRenderPlan` içinde uygulanır, atlananlar `garmentNotes`). Mockup sayfası sıralama/filtreleri `lib/mockups/selection.ts`.
  - **Etsy varyasyon görselleri:** gönderimde yeni "Varyasyon görselleri" adımı (`lib/sync/variation-images.ts`): `ListingImage.colorValue` (mockup görselinin etkin profil rengi; mockup üretiminde yazılır) → envanterden okunan `value_id` ile `POST /shops/{shop}/listings/{id}/variation-images` (`req.updateVariationImages`, Etsy operationId `updateVariationImages`; yol sahiplik kilidinden geçer, yalnızca uygulama ilanı). Hata uyarıya dönüşür.
  - Baskı kutuları mockup'a aittir (bağlı tüm profiller paylaşır); her boş mockup'ta ön/arka/cep/omuz/kol/yaka için birden çok **baskı kutusu** olabilir.
  - Kutular taşınır, boyutlandırılır ve döndürülür; 4 köşe perspektif modu (homografi) vardır.
  - Kutu başına gölge ve kırışıklık kaydırıcıları, örnek tasarımla canlı önizleme.
  - **Otomatik bul**: fotoğraftaki tişörtü bulup göğüs bölgesi için bir kutu önerir.
  - Drive'a elle konan dosyalar **Drive'dan ekle** (Picker) ile alınır.
- **İlanlara yayma**: profil kaydedilince bağlı ilanlarda nelerin değişeceği önizlenir. Elle düzenlenen ilan profilden kopar; ilan sayfasındaki **Profile geri bağla** ile yeniden bağlanır.

### Etsy ücretleri

**Ayarlar > Etsy Ücretleri** kartında listeleme ücreti ($0.20), işlem ücreti (%6.5), ödeme işleme (%3 + $0.25) ve isteğe bağlı Offsite Ads oranı değiştirilebilir. İşlem ve ödeme ücretleri fiyat + alıcının ödediği kargo üzerinden hesaplanır. Marj = net kâr / (fiyat + kargo).

### İçe / dışa aktarma

`/profiles` sayfasındaki **Şablonu indir** düğmesi boş bir `.xlsx` (başlık satırı, who_made / when_made / is_digital açılır listeleri ve her sütunu açıklayan **Rehber** sayfası) indirir. **İçe Aktar** dosyayı önizler (satır başına hatalar, "N yeni, M güncellenecek") ve onaydan sonra kaydeder. **Excel'e Aktar** tüm profilleri aynı sütunlarla dışa aktarır; dosya tekrar içe aktarılabilir.

> Fiyatlandırma sütunları (hepsi isteğe bağlı; eski dosyalarda yoksa mevcut değerler korunur): `price_vary_on`, `color_prices`, `color_costs`, `cell_prices`, `cell_costs`, `disabled_combos` (aşağıdaki tabloya bakın). Eski `cell_overrides` (JSON) sütunu hâlâ okunur, dışa aktarmada boş yazılır.

Bir satır = bir profil; `name` ile eşleşen profil güncellenir. Listeler virgülle ayrılır; `size_prices` ve `size_costs` bedenlerle sırayla eşleşir (boş girdilere izin verilir).

| Sütun | Zorunlu | Açıklama |
| --- | --- | --- |
| `name`, `title_suffix`, `description`, `price` | evet | Ad, başlık eki, açıklama (`{design}`), baz fiyat ($) |
| `quantity`, `size_name`, `color_name` | hayır | Boşsa 999, Size, Color |
| `sizes`, `size_prices`, `size_costs` | hayır | Bedenler ve bedene özel fiyat / maliyet ($) |
| `light_colors`, `dark_colors` | hayır | Açık ve koyu renkler |
| `taxonomy_id`, `shipping_profile_id`, `return_policy_id`, `readiness_state_id`, `production_partner_ids` | hayır | Etsy kimlikleri (boşsa Ayarlar varsayılanı) |
| `materials`, `who_made`, `when_made`, `is_digital` | hayır | Malzemeler, `i_did`, `made_to_order`, TRUE/FALSE |
| `price_vary_on` | hayır | `none`, `size`, `color`, `both` veya `auto` (mevcut fiyatlardan çıkar). Boşsa mevcut ayar korunur |
| `color_prices`, `color_costs` | hayır | Renk fiyat/maliyet ($): `Black=26.99; White=24.99` |
| `cell_prices`, `cell_costs` | hayır | Hücre fiyat/maliyet ($): `Short Sleeve / M\|Black=26.99; Youth / S\|White=19.99` (`beden\|renk=tutar`) |
| `disabled_combos` | hayır | Kapalı kombinasyonlar: `Youth / XS\|Black; Youth / XS\|Navy` |
| `base_cost`, `buyer_shipping`, `notes` | hayır | Baz maliyet ($), alıcının ödediği kargo ($), not |
| `catalog_style` | hayır | Boş ürün modeli (marka kataloğu): `cc-1717`, `cc-6014`, `cc-1566`, `gildan-5000`, `gildan-64000`, `gildan-18000`, `gildan-18500`; boşsa yok |

Bir profil silindiğinde o profille oluşturulmuş ilanlar silinmez; yalnızca profil bağlantısı kalkar.

## Google Drive

Tasarım görselleri (PNG) bu siteden yüklenir ve **kendi Google Drive hesabınızda** saklanır. Bağlantı bir **kullanıcı OAuth bağlantısıdır** ("Google ile Bağlan"); servis hesabı kullanılmaz (servis hesaplarının kişisel Drive'da depolama kotası yoktur, dosya sahibi olamazlar). İstenen izinler dardır: `https://www.googleapis.com/auth/drive.file` (uygulama yalnızca **kendi oluşturduğu** klasör ve dosyaları görür; Drive'ınızdaki diğer dosyalara erişemez) ile hesabı göstermek için `openid` ve `email`. Bağlanınca Drive'ınızın kökünde **JVS - Listing Tool** klasörü oluşturulur. **Ayarlar → Drive → Ana klasörü seç** ile başka bir ana klasör seçilebilir; istenirse mevcut bölüm klasörleri yeni klasöre taşınır. Aşağıda "JVS - Listing Tool" geçen yerler seçili ana klasör anlamındadır.

Dosyalar tarayıcıdan doğrudan Google'a yüklenir (sunucu yalnızca yükleme oturumunu açar), bu yüzden Vercel'in 4,5 MB istek sınırına takılmaz.

### Kurulum

1. [Google Cloud Console](https://console.cloud.google.com/)'da yeni bir proje oluşturun.
2. **APIs & Services → Library** bölümünde **Google Drive API**'yi etkinleştirin (Enable).
3. **APIs & Services → OAuth consent screen**:
   - User type: **External**; uygulama adı, destek e-postası ve geliştirici e-postası girin.
   - Scopes: `.../auth/drive.file`, `openid`, `email` ekleyin.
   - **Publish app → In production** yapın. (Testing modunda yenileme jetonları 7 gün sonra sona erer ve bağlantı kopar.) `drive.file`, `openid` ve `email` hassas olmayan kapsamlar olduğu için Google doğrulaması gerekmez; bağlanırken bir kez "Google bu uygulamayı doğrulamadı" uyarısı görebilirsiniz — kendi hesabınız için **Gelişmiş → (uygulama adı)'na git** diyerek devam edebilirsiniz.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**:
   - **Authorized redirect URIs** olarak **ikisini de** ekleyin:
     - `http://localhost:3000/api/google/callback`
     - `https://etsy-tool.example.com/api/google/callback`
   - Oluşan **Client ID** ve **Client secret** değerlerini kopyalayın.
5. `.env` dosyasına yazın:

   ```env
   GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/google/callback
   ```

6. Uygulamayı yeniden başlatın, **Ayarlar → Google Drive → Google ile Bağlan**'a tıklayıp hesabınızı seçin ve izni onaylayın. Bağlantı kurulunca kartta hesabınız ve **JVS - Listing Tool** klasörü görünür; **Bağlantıyı test et** klasörü doğrular, **Bağlantıyı kes** erişimi kaldırır (Drive'daki dosyalar silinmez).

> Bağlantı sırasında "yenileme jetonu alınamadı" hatası çıkarsa [myaccount.google.com/permissions](https://myaccount.google.com/permissions) adresinden bu uygulamanın erişimini kaldırıp yeniden bağlanın.

### Google Picker (ana klasör / elle eklenen dosyaları seçme)

Uygulama yalnızca `drive.file` kapsamını kullandığı için, kendi oluşturmadığı klasör ve dosyalara ancak Google Picker ile siz seçince erişir (ör. **Ayarlar → Drive → Ana klasörü seç**). Bunun için:

1. OAuth istemcisiyle aynı Google Cloud projesinde **Google Picker API**'yi etkinleştirin.
2. **Credentials → API key** oluşturun; *Websites* (HTTP referrers) kısıtına üretim alan adınızı (`https://etsy-tool.example.com/*`), `http://localhost:3000/*` ve **`https://docs.google.com/*`** adreslerini ekleyin. Seçici penceresi docs.google.com üzerinden çalıştığı için bu adres olmadan Picker "API geliştirici anahtarı geçersiz" hatası verir. *API restrictions* kısmına **Google Picker API** ve **Google Drive API**'yi ekleyin.
3. Cloud console ana sayfasındaki **Project number** değerini alın.
4. Ortam değişkenleri (yalnızca sunucuda okunur; `NEXT_PUBLIC_` öneki **kullanmayın**, yoksa anahtar sitenin herkese açık JavaScript dosyalarına gömülür). Vercel'de Production + Preview + Development için ekleyip yeniden dağıtın:

   ```env
   GOOGLE_PICKER_API_KEY=AIza...
   GOOGLE_CLOUD_PROJECT_NUMBER=123456789012
   ```

Anahtar sitenin JavaScript dosyalarına gömülmez. Yalnızca giriş yapmış kullanıcıya, seçici açılırken sunucu eylemiyle (`getPickerSessionAction`) verilir. Picker tarayıcıda çalıştığı için anahtar o anda tarayıcıya ulaşır; bu Google'ın tasarımıdır. Bu yüzden 2. adımdaki HTTP referrer ve "yalnızca Picker API" kısıtlarını mutlaka uygulayın.

Bu değişkenler yoksa Ayarlar'daki **Ana klasörü seç** düğmesi kapalı olur; diğer **Drive'dan ekle** düğmeleri ise basınca kurulum uyarısı gösterir.

### Vercel

**Project → Settings → Environment Variables** (Production) bölümüne `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` ve `GOOGLE_REDIRECT_URI=https://etsy-tool.example.com/api/google/callback` değerlerini ekleyin, ardından yeniden dağıtın (redeploy). Veritabanında yeni tablolar (`GoogleConnection`, `Section`, `Sku`, `SkuFile`) için `npm run db:migrate:turso` çalıştırmayı unutmayın (Niş/Tasarım tabloları kaldırıldı).

## Bölümler ve SKU'lar

**Bölüm**, Etsy mağazanızdaki bir *shop section*'dır (ör. Halloween). **SKU** ise bir tasarımdır (ör. `HAL-0001`); ön / arka / kol / diğer baskı dosyalarından oluşabilir. Arayüzde yalnızca "Bölüm" ve "SKU" kelimeleri kullanılır.

- `/bolumler`: bölüm tablosu (ad, kod, SKU sayısı, sıradaki SKU, Etsy ve Drive durumu). **Yeni Bölüm** ad (en fazla 24 karakter, Etsy sınırı) ve kodu (2-6 karakter, `A-Z0-9`; addan otomatik önerilir, ör. Halloween → `HAL`, Dog Mom → `DM`) alır. Bağlıysa Google Drive'da `JVS - Listing Tool/<Bölüm adı>` klasörü de oluşturulur; oluşamazsa bölüm yine kaydedilir ve satırdaki **Klasör oluştur** ile yeniden denenir.
- **Etsy'den eşleştir** / **Bölümler ↔ Etsy** senkronu: mağazanın bölümlerini Etsy'den OKUR ve yerel bölümlerle önce Etsy kimliğine, sonra başlığa (büyük/küçük harf duyarsız) göre eşler. Eşleşmeyen Etsy bölümleri yerel bölüm olarak oluşturulur (içe aktarılmış, salt okunur). Etsy'de karşılığı olmayan yerel bölümler, ilk ilanları Etsy'ye gönderilirken Etsy'de otomatik oluşturulur.
- **Düzenle / Sil**: yeniden adlandırma Drive klasörünü de günceller. Kod yalnızca ilk SKU oluşturulmadan önce değiştirilebilir. Bölüm silme, içindeki tüm SKU'ları ve uygulama ilanlarını da çöp kutusuna (Silinenler) taşır; içe aktarılmış ilanlar yalnızca bağlantısını kaybeder. Drive klasörü Drive çöpüne taşınır (kalıcı silinmez), Etsy'deki bölüm silinmez.
- **SKU kodu** `<BÖLÜM KODU>-<4 haneli sayı>` biçimindedir; numara her bölümde 1'den başlar. Silinen SKU'ların bıraktığı boşluklar önce doldurulur, sonra en büyük numaradan devam edilir (ör. 1–10 var ve 7 silinmişse yeni SKU 7, ondan sonraki 11 olur); bölümde hiç SKU kalmazsa 1'e döner. Silinenler'den geri yüklenen SKU'nun numarası bu arada verilmişse SKU bölümün ilk boş numarasıyla geri gelir.
- Drive düzeni: `JVS - Listing Tool / <Bölüm> / <SKU kodu> / <dosyalar>`.
- `/bolumler/[id]`: bölümün SKU kartları (küçük resim, dosya rozetleri Ön/Arka/Kol, mürekkep tonu, satır içi ad düzenleme, listelendiği profiller; mürekkep filtresi ve arama). Dosyası yüklenmemiş SKU'larda **Taslak** rozeti görünür; başarısız/bekleyen dosyalar ayrı rozetle gösterilir. SKU'lar kart üzerindeki seçim kutularıyla toplu silinebilir (**Seçilenleri sil**); silinenler Silinenler'e gider, boşalan numaralar sonraki yeni SKU'lara verilir.

Her SKU'nun bir **mürekkep tonu** vardır (açık / koyu / her ikisi); profil renk uyumluluğu bunu kullanır. SKU durumu `draft` (dosya yok) veya `ready` (en az bir dosya yüklendi) olur.

## Tasarım yükleme (Liste üret → Sıfırdan tasarım at)

Liste üret sihirbazının **Sıfırdan tasarım at** ekranı (`/yeni-urun?step=upload`; eski `/tasarim-yukle` adresi buraya yönlenir) çok sayıda baskı dosyasını (PNG, JPG, WEBP; dosya başına en fazla 100 MB, bir seferde en fazla 300 dosya) SKU'lara ve tasarımlara ayırıp **tarayıcıdan doğrudan Google Drive'a** yükler. Dosya baytları sunucumuzdan geçmez (Vercel'in ~4,5 MB istek sınırına takılmaz); sunucu yalnızca yükleme oturumunu açar ve bitince dosyayı Drive'dan doğrular. Google Drive bağlı değilse veya hiç Bölüm yoksa sayfa uyarı gösterir ve yükleme kapalıdır.

### Veri modeli: SKU > tasarımlar > dosyalar

- **SKU** (ör. `CHR-0001`) bir Bölüm için ayrılır; silinen SKU'ların numaraları boşluk olarak önce doldurulur (bkz. Bölümler ve SKU'lar). Uygulamadaki adı SKU kodudur; yüklenen dosyanın özgün adı yalnızca bilgi olarak saklanır.
- Bir SKU, **1..N numaralı tasarım** içerir (Etsy'deki "design variations"; ör. aynı SKU'da 10 farklı tasarım). Tek tasarımlı SKU'lar da `- 1` kullanır.
- Her tasarımın kendi **mürekkep tonu** vardır: **Koyu tişört için** (açık mürekkep), **Açık tişört için** (koyu mürekkep) veya **Her ikisi**. Ton yalnızca üst veridir; SKU kodunda, dosya adında veya klasör adında asla geçmez. SKU'nun `inkTone` alanı türev özettir: tüm tasarımlar aynı tondaysa o ton, karışıksa `any`; tasarımlar değişince yeniden hesaplanır (Mockup bu özeti kullanır).
- Her tasarımda zorunlu bir **ön**, isteğe bağlı bir **arka** ve bir **kol** dosyası vardır.

### Drive düzeni ve dosya adları

`JVS - Listing Tool / <Bölüm> / <SKU kodu> /` klasöründe dosya adları otomatik üretilir (uzantı küçük harfle korunur):

| Dosya | Ad |
| --- | --- |
| Ön | `CHR-0001 - 1.png` |
| Arka | `CHR-0001 - 1 - arka.png` |
| Kol | `CHR-0001 - 1 - kol.png` |

### Dosya adlarından otomatik eşleştirme

Varsayılan olarak bırakılan **her ön dosya kendi SKU'sunu** (tek tasarımlı) oluşturur. Arka/kol dosyaları, adın **sonundaki** rol belirteciyle ( `_`, `-`, boşluk veya `.` ile ayrılmış) adı eşleşen tasarıma bağlanır (büyük/küçük harf ve ayırıcı farkı yok sayılır):

| Rol | Belirteçler |
| --- | --- |
| Ön | `front`, `on`, `ön`, `f` (belirteçsiz dosya da Ön sayılır) |
| Arka | `back`, `arka`, `b` |
| Kol | `sleeve`, `kol`, `sleeveleft`, `sleeveright`, `sol`, `sag`, `sağ` |

Örnek: `kedi.png`, `kedi_arka.png`, `kedi_kol.png` → tek SKU, tek tasarım (Ön + Arka + Kol). Eşleşmeyen arka/kol dosyaları uyarıyla ayrı bir listede görünür; bir tasarıma elle bağlanabilir, "Ön dosya yap" ile kendi tasarımı olabilir ya da kaldırılabilir (bağlanmayanlar yüklenmez).

### Birleştirme, ayırma ve düzenleme

- Satırların onay kutularıyla birden çok SKU seçip **Tek SKU'da birleştir**'e basın: tasarımlar ilk seçilen SKU'da, mevcut sırayla toplanır. **Ayır** bir tasarımı kendi SKU'suna çıkarır. Her tasarım için yukarı/aşağı okları sırayı, tasarım satırı tonu, arka/kol ekleme-kaldırma ve tasarımı kaldırma işlemlerini sağlar.
- Üstteki **Bölüm** ve **mürekkep tonu** seçimleri elle değiştirilmemiş her SKU/tasarıma uygulanır; her biri ayrıca ezilebilir. Sayaçlar "N SKU · M tasarım · K dosya" gösterir. Her SKU kartında tahmini SKU kodu ve tahmini Drive dosya adları görünür (numaralar yükleme anında ayrıldığından "tahmini" yazar).
- Doğrulama: her SKU'nun bir Bölümü ve en az bir tasarımı olmalı; her tasarımda tam bir ön, en çok bir arka ve bir kol dosyası bulunur (bir SKU'da en çok 50 tasarım).

### Yükleme ve yeniden deneme

SKU'lar sunucuya gruplar halinde (en çok 25 SKU / 160 dosya) hazırlattırılır; dosyalar aynı anda en fazla 3 tane olacak şekilde yüklenir. Dosya başına ilerleme çubuğu, SKU durumu (Bekliyor / Yükleniyor / Tamam / Hata) ve genel ilerleme gösterilir; yükleme sürerken sayfayı kapatmaya çalışırsanız tarayıcı uyarır. Yüklenen her dosya sunucuda doğrulanır (Drive'da var, beklenen SKU klasöründe, boyutu eşleşiyor); SKU, **her tasarımının ön dosyası yüklenince** `ready` olur. Başarısız dosyada **Tekrar dene** aynı kayıt için yeni bir yükleme oturumu açar. Bitince her SKU kodu tasarım sayısıyla özetlenir ve SKU sayfasına bağlanır. **Bu SKU'lar için mockup üret** düğmesi, Mockup sayfasını o SKU'lar seçili açar (`/mockup?section=&skus=`). Bu sayfa yalnızca Google Drive ile konuşur, Etsy'ye hiçbir şey yazmaz.

### Klasör yükleme ve otomatik kontroller

- **Klasör sürükle / Klasör seç**: alt klasörler de okunur. "Her alt klasör ayrı SKU" düzeninde bir klasördeki tasarımlar tek SKU olur; 30'u aşan tasarımlar otomatik olarak yeni SKU'lara bölünür. Rol ekleri `_front/_back/_sleeve` ve `ön/arka/kol` da tanınır.
- **Kontroller** (`src/lib/uploads/checks/`, tarayıcıda Web Worker içinde çalışır):
  - Mürekkep tonu önerisi; seçimle uyuşmazsa uyarı.
  - Çözünürlük ve baskı kalitesi uyarıları.
  - Şeffaf kenar kırpma.
  - İçerik özetiyle (`SkuFile.contentHash`) **kopya tespiti**; "Yine de yükle" ile geçilebilir.
- **Tişört önizlemesi**: her tasarım koyu ve açık tişört zemininde gösterilir.

### SKU sayfası (yükleme sonrası düzenleme)

Bölüm sayfasındaki SKU kartı (`/bolumler/<bölüm>/sku/<sku>`) tasarımları küçük resimleriyle listeler (başlık SKU kodu, altyazı "N tasarım"):

- **Mürekkep tonu** anında kaydedilir ve SKU'nun türev tonu yeniden hesaplanır.
- **Yukarı/aşağı** tasarımları yeniden sıralar: numaralar 1..N olarak bitişik kalır ve Drive dosyaları yeni numaralara göre yeniden adlandırılır (ad çakışmasın diye önce geçici ada, sonra son adına). Veritabanı gerçek kaynaktır; Drive yeniden adlandırması başarısız olursa uyarı gösterilir.
- **Tasarımı sil**: Drive dosyaları çöpe taşınır (kalıcı silme yok), kalan tasarımlar yeniden numaralanıp adlandırılır. SKU'nun tek tasarımı veya ilanı varsa silinemez.
- **Tasarım ekle**: aynı tarayıcı-Drive akışıyla N+1... numaralı yeni tasarımlar yükler.
- **Değiştir**: bir dosyayı yenisiyle değiştirir; aynı kalite ve kopya kontrolleri uygulanır.
- **Arka/kol ekle veya kaldır**: kaldırılan dosya Drive'da çöpe taşınır.
- **Not**: SKU'ya yalnızca sizin göreceğiniz bir not.
- **Başka bölüme taşı**: önce önizleme gösterilir. SKU hedef bölümde yeni numara alır, Drive klasörü taşınır ve dosyalar yeniden adlandırılır. Bağlı uygulama ilanlarının bölümü değişir; ilanın Etsy SKU alanı yeni koda göre yeniden üretilir (`CHR-0005-CC1` -> `HAL-0012-CC1`, `-2` soneki ve benzersizlik korunur; elle değiştirilmiş SKU'lara dokunulmaz) ve üretilmiş mockup dosyaları (veritabanı + Drive) yeni kodla adlandırılır. Etsy'de olan ilanlar "değişti" olarak işaretlenir; içe aktarılan ilanlara dokunulmaz. Önizleme bu değişikliklerin hepsini gösterir.
- **SKU'yu sil**: ilanı olmayan SKU'nun Drive klasörü çöpe taşınır; boşalan SKU numarası bir sonraki yeni SKU'ya verilir.

## Mockup (taslak oluşturma)

`/mockup` sayfası (ve sihirbazın **Mockup** adımı) bölüm, SKU ve profil seçimini tek sayfada üç adımda birleştirir ve seçilen her SKU × profil çifti için yerel bir **taslak ilan** oluşturur. Seçili bölüm `?section=` adres parametresinde tutulur.

1. **Bölüm**: aktif bölümler (hazır SKU sayısı). Bölüm yoksa Bölümler sayfasına yönlendirilirsiniz.
2. **SKU'lar**: bölümün yalnızca durumu "hazır" olan (dosyası yüklenmiş) SKU'ları. Ad/SKU araması, mürekkep filtresi, "Tümünü seç" / "Seçimi temizle" ve "Tüm profillerle listelenmişleri gizle" seçeneği vardır. Her kartta SKU'nun listelendiği profiller rozet olarak görünür.
3. **Profiller**: aktif profiller (fiyat aralığı, açık/koyu renk ve beden sayısı). Birden fazla seçilebilir.

**Özet** kartı "N SKU × M profil = K kombinasyon" toplamını, zaten var olan (atlanacak) çiftleri, renk uyumsuzluğu nedeniyle atlanacakları ve oluşturulacak taslak sayısını gösterir. **Mockup üret** görselli, **Yalnızca taslak oluştur, görselsiz** ise görselsiz taslaklar oluşturur:

- Her çift için ilan `skuId` + `profileId` ile kaydedilir ve `sectionId` SKU'nun bölümüdür; aynı çift zaten varsa atlanır (benzersizlik veritabanında da zorunludur).
- İlan SKU'su `<SKU KODU>-<PROFİL KODU>` olur (ör. `HAL-0001-CCT`, en fazla 32 karakter, yalnızca `A-Z0-9-`); aynı SKU'lu ilan varsa `-2`, `-3`... eklenir. Başlık, açıklama, bedenler ve SKU'nun mürekkep tonuna uygun renkler profilden alınır.
- Taslaklar yalnızca yerel veritabanında oluşturulur; Etsy'ye gönderilmez. Sonuç kartındaki **İlanlarda aç** düğmesi, eşitlenmemiş ilanları (`/listings?view=table&sync=unsynced`) açar.

Bir çağrıda en fazla 100 SKU, 10 profil ve 500 kombinasyon işlenir.

### Mockup görselleri

- Görseller **tarayıcıda canvas ile** çizilir (`src/lib/mockups/`). Tasarım, SKU'nun tonuna uyan renkteki boş mockup'ın baskı kutularına yerleştirilir: döndürme, 4 köşe perspektif (mesh warp + homografi), kumaş gölgesi ve kırışıklık uygulanır.
- Önce tüm kombinasyonlar çizilip tek ekranda gösterilir. Her ilana girecek görseller seçilir; beğenilmeyenler **Tekrar çiz** ile yenilenir.
- **Hepsini sırayla Drive'a yükle**: görseller `<SKU klasörü> / <profil adı>` altına sırayla yüklenir ve taslak ilanlara bağlanır. Yarıda kalırsa kaldığı yerden devam eder. **Seçilmeyenleri de Drive'a kaydet** ve **Önceki mockup'ları çöpe taşı** seçenekleri vardır.

## Tasarım stüdyosu (Gemini)

- Ortam değişkenleri: `GEMINI_API_KEY` (zorunlu; aistudio.google.com, faturalandırma açık), isteğe bağlı `REMOVE_BG_API_KEY`, `PHOTOROOM_API_KEY`. Anahtarlar yalnızca sunucuda kullanılır.
- API: `POST https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` (`x-goog-api-key`); görselde `generationConfig.responseModalities ["TEXT","IMAGE"]` ve `imageConfig {aspectRatio, imageSize}`; yanıt `candidates[0].content.parts[].inlineData`.
- Görseller Drive'da `Tasarım Stüdyosu` klasörüne (sunucudan; 5 MB üstü resumable) kaydedilir; temizlik tarayıcıda yapılır; bölüme aktarma mevcut yükleme akışını kullanır.
- Kişiselleştirme şablonları (`/studyo/sablonlar`): Fabric.js 7.4.0 yalnızca etkileşim; yazı ve görsel `src/lib/studio/editor-render.ts` ile 2D canvas'ta çizilir, dışa aktarma aynı kodla (PNG'ye 300 ppi `pHYs`). Fontlar: Google Fonts `<link>` + `/api/studio/font/{id}` (`FontFace`).
- Migration: `20261215000000_design_studio`, `20261216000000_personal_samples`, `20261217000000_design_templates`.

## Bildirimler, Katalog ve Drive özellik klasörleri

- **Bildirim zili** (üst çubuk): Kurulum (eksik ayarlar) + Bildirimler (`Notification` tablosu). Yeni sipariş kontrolü `GET /shops/{shop}/receipts` ile **yalnızca okur** (`transactions_r` izni zaten istenir); alıcı bilgisi saklanmaz; açık sayfada en fazla 5 dakikada bir ve gece cron'unda (`/api/cron/purge-trash`). İlk çalışmada geçmiş siparişler bildirilmez.
- **Katalog** (`/katalog`): tamamen kullanıcı verisi — `CatalogCategory` (ana tür) → `CatalogBrand` → `CatalogModel`, renkler tek ortak listede `MockupColor` (ayrı sayfa `/renkler`; ad ≤ 20 karakter, ≤ 300 renk), model renkleri `CatalogModelColor` bağlantısı; migration `20261214000000_user_catalog`, `20261218000000_shared_colors` (eski katalog renkleri ve mockup şablonu renkleri silindi, profillerin eski model bağlantıları temizlendi). Mockup şablonu renk kodu: `MockupColor.hex`. Bildirimler: `20261213000000_notifications`.
- **Drive özellik klasörleri:** Ayarlar → Google Drive. Profiller, Mockup şablonları ve Yedekler için ayrı klasör (`Setting` anahtarları `drive_folder_profiles`, `drive_folder_mockupLibrary`, `drive_folder_backups`); seçilmezse ana klasörün altındaki varsayılan alt klasör.

## Niş bulucu (`/nisler`) ve Niş takvimi (`/bolumler/takvim`)

- Niş bulucu Etsy'nin herkese açık aramasını (`GET /v3/application/listings/active`) **yalnızca API anahtarıyla** okur (`ETSY_API_KEY` + `ETSY_SHARED_SECRET`; mağaza bağlantısı gerekmez). Analiz başına en fazla 3 istek; sonuçlar `NicheSearch` tablosunda 6 saat önbellekte. Fikirler (eski Takip listesi) `NicheIdea` tablosunda (yerel); prompt'lar `DesignPrompt.ideaId` ile fikre bağlanır.
- Niş takvimi verisi koddadır (`src/lib/niche/seasons-data.ts`): 36 dönem, son tarihler, renk önerileri, niş ifadeleri. Migration: `20261210000000_niche_finder`.

## Boşluk kırp (`/katalog/kirp`)

Tasarımın etrafındaki boş alanı (şeffaf ya da düz renk kenar) sıfır boşlukla keser; pikseller ve çözünürlük değişmez, arka plan silinmez. Çıktı PNG, 300 ppi. **Tamamen tarayıcıda çalışır**: ortam değişkeni, API anahtarı, model indirmesi veya sunucu işi yoktur (eski `/katalog/vektor` ve `/katalog/arka-plan` buraya yönlenir).

- Saf kırpma kodu: `src/lib/imgtrim/trim.ts` (testli).
- **SKU klasörüne kaydet:** sonuç `<ad>_kirp.png` olarak SKU klasöründeki `Kirpilmis` alt klasörüne yüklenir; özgün dosya değişmez.

## Senkron

`src/lib/sync-ops/` altındaki senkronlar **plan → seçim → uygula** düzeninde çalışır:

1. Önce ne değişeceği listelenir.
2. Yalnızca işaretlenen maddeler uygulanır.
3. Uygulamadan önce plan yeniden hesaplanıp doğrulanır.

Hiçbir senkron Drive'da dosya silmez. Drive'da artık olmayan ya da çöpte olan dosyaların kayıtları ise planda "Veritabanından silinecek" (`delete`) olarak, baştan seçili gelir ve uygulanınca veritabanından silinir:

- Arka/kol dosyası: yalnızca o dosya kaydı.
- Ön dosya: tasarımın tamamı; kalan tasarımlar 1..N yeniden numaralanır ve Drive dosyaları yeniden adlandırılır. Son tasarımsa SKU da silinir (ilanı varsa SKU kalır, taslak olur).
- Boş mockup ve sabit medya: satır silinir.
- Üretilen mockup: satır ve uygulama ilanlarındaki aynı görsel silinir; Etsy'ye gönderilmiş ilan "değişti" olur. İçe aktarılan ilanlara dokunulmaz.

Klasörü silinen bölüm/SKU kayıtları silinmez; klasör yeniden oluşturulur.

Senkron türleri:

- Bölümler ↔ Etsy
- Etsy kargo / iade / hazırlık
- Drive klasörleri
- Profil boş mockup'ları
- Profil sabit medyası
- Tasarım dosyaları
- Üretilen mockuplar

**Sistem → Sağlık ve senkron** (`/sistem/saglik`) tüm türleri tek sayfada toplar (**Hepsini kontrol et**); her çalışma `SyncRun` tablosuna yazılır. Gece Vercel Cron'u (`/api/cron/purge-trash`, `CRON_SECRET` gerekir) aynı kontrolleri **yalnızca okuyarak** çalıştırır (`src/lib/sync-ops/nightly.ts`); hiçbir şey uygulanmaz, bekleyen sorunlar Ana sayfa'daki Yapılacaklar'da görünür. Ayarlar'daki eski senkron kartı kaldırıldı; yerine bu sayfaya bir bağlantı kartı vardır.

**İlanlar → "…" menüsü → Tüm listeleri senkron et** (`src/lib/sync/sync-all.ts`) Etsy'den ilanları okur ve Etsy'ye hiçbir şey yazmaz:

- Yeni ilanları içe aktarılmış (salt okunur) olarak ekler.
- İçe aktarılan ilanları günceller.
- Uygulama ilanlarının yalnızca durumunu yeniler.
- Etsy'de bulunamayanları `etsyMissingAt` ile işaretler.

## Etsy Ads

Etsy API'sinde Ads uç noktası yoktur. İlan sayfasındaki **Ads** anahtarı yalnızca yerel bir takip alanıdır (`Listing.adsEnabled`). Anahtar Etsy Ads sayfasına (`https://www.etsy.com/your/shops/me/advertising`) bağlantı verir; reklamı Etsy panelinden açarsınız. Listede Ads filtresi vardır. Toplu Düzenle'de isteğe bağlı **Ads** sütunu (`ads`: TRUE/FALSE; Excel dışa/içe aktarmada da bulunur, boş = değişmez) ve `Toplu Değişiklik > Ads aç / Ads kapat` vardır; içe aktarılan ilanlarda da çalışır ve ilanı "gönderilmeli" yapmaz.

## Yayına hazırlık kontrolü

`src/lib/readiness/check.ts` (`checkListingReadiness`) bir ilanın Etsy'ye gönderilmeye hazır olup olmadığını denetler. **Hatalar** gönderimi engeller (sunucuda `src/lib/sync/push.ts` içinde de uygulanır; tek ilan, toplu gönderim ve deneme aynı kodu kullanır): görsel yok, başlık boş/140+ karakter/geçersiz, açıklama boş, fiyat yok veya Etsy sınırı dışında, etkin kombinasyon yok, kategori / kargo profili / iade politikası / hazırlık süresi yok (Ayarlar varsayılanlarından sonra), geçersiz kişiselleştirme, 13'ten fazla ya da 20+ karakterli etiket ve gönderimin diğer doğrulamaları. **Uyarılar** engellemez: 13'ten az etiket, 5'ten az görsel, kısa başlık (<40) ve açıklama (<200; şablon kodları çözüldükten sonra), malzeme yok, profile bağlı değil, bilinmeyen şablon kodu, etkin renkler için üretilmiş mockup eksik. İçe aktarılan ilanlar kontrol edilmez. İlan sayfasında **Yayına hazırlık** sekmesi, İlanlar'ın Liste ve Tablo görünümlerinde "Hazır / N sorun" rozeti ve **Sorunlular / Uyarılı** filtresi vardır.

### Profil dosya biçimi (genel varyasyonlar)

Her varyasyon için (N = 1, 2, 3): `variation_N_name`, `variation_N_values` (virgülle), `variation_N_is_color` (TRUE/FALSE), `variation_N_shades` (değerlerle sıralı `light`/`dark`), `variation_N_value_prices`, `variation_N_value_costs` (değerlerle sıralı, boş girdiye izin verilir: `24.99, , 27.99`). Ortak: `price_vary_on` (`none`, `variation:1`..`variation:3` — dosyada **1 tabanlı**, `all`, `auto`), `combo_prices`, `combo_costs` (`değer1|değer2|değer3=tutar; ...`) ve `disabled_combos` (`değer1|değer2|değer3; ...`); anahtarlar varyasyon sırasıyla "|" ile birleştirilir. Dışa aktarma yalnızca bu yeni sütunları yazar. Eski dosyalardaki `group_prices` / `group_costs` ve `variation_N_group_prices` / `_group_costs` sütunları hâlâ okunur: fiyatlar (kip `size`/`both` ya da `variation:N`/`all` ise) kendi fiyatı boş olan değerlere yazılır, grup bilgisi saklanmaz. Eski dosyalar (`size_name`, `sizes`, `size_prices`, `light_colors`, `dark_colors`, `cell_prices` ..., `price_vary_on` = `size`/`color`/`both`) aynen içe aktarılır (1. varyasyon beden, 2. renk); hem eski hem yeni sütun doluysa hata verilir; eski biçimli dosya 3 varyasyonlu mevcut bir profili güncelleyemez (uyarılır).

