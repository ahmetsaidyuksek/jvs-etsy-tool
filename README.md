# Etsy Listeleme Aracı

Etsy mağazanızdaki ilanları tek bir panelden yönetmek için geliştirilmiş bir Next.js uygulaması. Yeni ilan oluşturma, mevcut ilanları düzenleme, toplu işlemler ve ilan şablonları gibi özellikler bu projede adım adım eklenecek.

Teknolojiler: Next.js (App Router), TypeScript, Tailwind CSS, shadcn/ui.

## Kurulum

```bash
npm install
cp .env.example .env
npm run dev
```

Ardından tarayıcıda [http://localhost:3000](http://localhost:3000) adresini açın.

`.env` dosyasındaki değerleri kendi ortamınıza göre doldurun.

## Veritabanı

Veritabanı katmanı Prisma ORM ile yazılmıştır. Yerelde SQLite (`file:./dev.db`), üretimde Turso (libSQL) kullanılır. İkisi de aynı kod yolunu kullanır: Prisma + `@prisma/adapter-libsql`. Şema `prisma/schema.prisma` dosyasındadır, Prisma 7 yapılandırması `prisma.config.ts` içindedir. Prisma istemcisi `src/generated/prisma` altına üretilir ve git'e eklenmez.

### Yerel kurulum

```bash
npm install            # postinstall ile prisma generate çalışır
cp .env.example .env   # DATABASE_URL="file:./dev.db" olarak ayarlayın
npm run db:migrate     # migrasyonları uygular (ilk kurulumda init migrasyonu oluşturur)
npm run db:studio      # veritabanını tarayıcıda inceler
npm run db:reset       # veritabanını sıfırlar, migrasyonları yeniden uygular
```

Yerel veritabanı dosyası proje kökünde `dev.db` olarak oluşur ve git'e eklenmez.

### Turso (üretim) kurulumu

1. Turso CLI ile veritabanı oluşturun:

   ```bash
   turso db create etsy-listeleme
   turso db show etsy-listeleme --url          # libsql://... adresini verir
   turso db tokens create etsy-listeleme       # TURSO_AUTH_TOKEN değeri
   ```

2. Vercel projesinin ortam değişkenlerine ekleyin:
   - `DATABASE_URL` = `libsql://...turso.io` adresi
   - `TURSO_AUTH_TOKEN` = yukarıdaki token

3. Şemayı Turso'ya uygulayın. Prisma'nın Turso'ya doğrudan migrasyon komutu yoktur; bunun için `scripts/turso-migrate.mjs` betiği vardır. `prisma/migrations` klasöründeki migration'ları sırayla uygular, uygulananları `_app_migrations` tablosunda tutar ve tekrar çalıştırıldığında sadece yenileri uygular (PowerShell):

   ```powershell
   $env:DATABASE_URL="libsql://..."; $env:TURSO_AUTH_TOKEN="..."; npm.cmd run db:migrate:turso
   ```

   Yeni bir şema değişikliğinde: önce yerelde `npm run db:migrate` ile migration oluşturun, sonra aynı komutu Turso için tekrar çalıştırın.

## Giriş

Panel tek kullanıcılı, şifre korumalıdır. İki ortam değişkeni gerekir:

- `APP_PASSWORD`: giriş şifresi
- `SESSION_SECRET`: oturum çerezini imzalamak için en az 32 karakterlik rastgele değer

Secret üretmek için:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

İkisini de `.env` dosyasına yazın. Vercel'de aynı değişkenleri proje ayarlarındaki Environment Variables bölümüne de ekleyin. Biri eksikse (veya `SESSION_SECRET` 32 karakterden kısaysa) kimse giriş yapamaz ve giriş sayfasında yapılandırma hatası görünür. Oturum 30 gün geçerlidir.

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
- **Arayüz**: içe aktarılan ilanlar "Mağazadan içe aktarıldı — salt okunur" olarak gösterilir; düzenlenemez, toplu kayda/toplu değişikliğe/Etsy gönderimine girmez. "Uygulamadan kaldır" yalnızca uygulamadaki kaydı siler, Etsy'ye dokunmaz. İçe aktarılan bölümlerin yeniden adlandırılması/silinmesi de yalnızca yereldir. Listede ve Toplu Düzenle'de "Kaynak" filtresi vardır.

## Toplu Düzenleme ve İçe Aktarma

İlanları tek tek oluşturmak yerine **Toplu Düzenle** (`/bulk`) sayfasını kullanın. Sayfa Excel benzeri bir tablodur (hücre düzenleme, ok/Tab/Enter ile gezinme, Excel'den çok hücreli kopyala-yapıştır).

### Akış
1. **Şablonu indirin**: `Dosya İçe Aktar` penceresindeki "Şablonu indir (.xlsx)" bağlantısı (`public/templates/etsy-import-sablonu.xlsx`; CSV sürümü de vardır). "Rehber" sayfasında alanların açıklaması bulunur.
2. **Doldurun ve içe aktarın**: `.xlsx` veya `.csv` (en fazla 5 MB, en fazla 2000 satır) dosyasını sürükleyin. Pencere "12 yeni, 3 güncellenecek (SKU eşleşti), 2 hatalı satır" özetini gösterir. Satırlar tabloya **kaydedilmemiş** olarak eklenir. Ayrıca Excel'den kopyaladığınız hücreleri doğrudan tabloya yapıştırabilirsiniz (satırlar gerekirse otomatik eklenir).
3. **Hataları düzeltin**: Geçersiz hücreler kırmızı görünür, üzerine gelince açıklama çıkar; araç çubuğunda hata sayısı yazar. Hatalı satırlar kaydedilmez.
4. **Toplu değişiklik uygulayın**: Satırları seçip `Toplu Değişiklik` menüsünden fiyat (sabit / yüzde / tutar, .99'a yuvarlama), adet, etiket (ekle / kaldır / değiştir), kategori, durum, kim yaptı, ne zaman yapıldı, kargo profili ve iade politikası değerlerini toplu atayın. Değişiklikler `Kaydet` denene kadar yalnızca tabloda kalır (Ctrl+S de kaydeder).
5. **Kaydedin**: `Kaydet (n)` yeni ve değişen satırları veritabanına yazar. Satır kimliği varsa o ilan güncellenir; yoksa **SKU eşleşen ilan güncellenir**; hiçbiri yoksa yeni ilan oluşturulur.
6. **Etsy'ye gönderin**: Satırları seçip `Seçilenleri Etsy'ye Gönder`'e basın. Kaydedilmemiş değişiklik varsa önce kaydetmeniz istenir. `state=active` satırlar Etsy'de yayınlanır (her aktif ilan için Etsy'nin $0,20 ilan ücreti); `draft` satırlar taslak kalır. Gönderim aynı anda 2 ilanla ilerler, iptal edilebilir ve hatalı satırlar "Hatalıları tekrar dene" ile yeniden gönderilebilir.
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
| `state` | hayır | `draft` (varsayılan) veya `active` |
| `shipping_profile_id`, `return_policy_id` | hayır | Boşsa Ayarlar'daki varsayılan gönderim sırasında kullanılır |
| `production_partner_ids` | hayır | Virgülle ayrılmış ID'ler (boşsa varsayılan) |
| `variation_1_name`, `variation_1_values` | hayır | Örn. `Size` ve `S, M, L, XL` |
| `variation_1_prices` | hayır | Değerlerle aynı sırada ve sayıda fiyatlar (`24.99, 24.99, 27.99`). Ondalık virgül kullanacaksanız `;` ile ayırın (`24,99; 27,99`) |
| `variation_2_name`, `variation_2_values` | hayır | İkinci varyasyon (fiyatsız). En fazla 2 varyasyon özelliği |
| `image_1` … `image_10` | hayır | `http(s)://` görsel adresleri; sıra görsel sırasıdır |

Notlar: CSV'de ayırıcı (`,` veya `;`) ve UTF-8 BOM otomatik algılanır. Varyasyon değerleri veritabanında alfabetik sırayla tutulduğundan, kaydedip yeniden açtığınızda değerlerin sırası (ve fiyatlarla eşleşmesi korunarak) alfabetik olabilir.

## Profiller

Profil, bir ürün tipinin (ör. Comfort Colors tişört, Gildan tişört, sweatshirt, çocuk) Etsy ilanı için gereken her şeyini tutar: başlık eki, açıklama şablonu, baz fiyat, bedenler (beden başına fiyat/maliyet), açık ve koyu renkler, Etsy ayarları (kategori, kargo, iade, hazırlık süresi, üretim ortağı, who/when made, malzemeler) ve maliyet bilgisi. **Bölüm**'ler ve **SKU**'lar (tasarımlar) ile birleştirilerek taslak ilanlar üretilir (bkz. aşağıdaki "Bölümler ve SKU'lar" ve "Mockup" bölümleri); ilanda `profileId` / `sectionId` / `skuId` alanları tutulur.

### Profil formu (`/profiles`)

- **Genel**: ad, başlık eki (canlı önizleme: "Spooky Cat Comfort Colors T-Shirt"), açıklama (`{design}` yer tutucusu tasarım adıyla değişir), baz fiyat, adet, not, aktif/pasif.
- **Bedenler**: sıralı liste; her bedenin kendi fiyatı ve maliyeti olabilir, boşsa baz değer kullanılır. "S, M, L, XL, 2XL" gibi hızlı ekleme.
- **Renkler**: her renk *açık* veya *koyu* tonda. Kural: **açık mürekkepli** tasarım yalnızca **koyu** kıyafetlere, **koyu mürekkepli** tasarım yalnızca **açık** kıyafetlere basılır; "her ikisi" ise tüm renkler kullanılır. Beden × renk en fazla 400 olabilir (Etsy sınırı).
- **Etsy Ayarları**: Etsy bağlıysa seçim kutuları, bağlı değilse elle numerik ID girişi. Boş bırakılan alanlarda **Ayarlar**'daki varsayılanlar kullanılır.
- **Maliyet ve Kâr**: beden başına satış fiyatı, maliyet, Etsy kesintisi, net kâr ve marj (%15 altı kırmızı, %30 altı sarı).

### Etsy ücretleri

**Ayarlar > Etsy Ücretleri** kartında listeleme ücreti ($0.20), işlem ücreti (%6.5), ödeme işleme (%3 + $0.25) ve isteğe bağlı Offsite Ads oranı değiştirilebilir. İşlem ve ödeme ücretleri fiyat + alıcının ödediği kargo üzerinden hesaplanır. Marj = net kâr / (fiyat + kargo).

### İçe / dışa aktarma

`/profiles` sayfasındaki **Şablonu indir** düğmesi boş bir `.xlsx` (başlık satırı, who_made / when_made / is_digital açılır listeleri ve her sütunu açıklayan **Rehber** sayfası) indirir. **İçe Aktar** dosyayı önizler (satır başına hatalar, "N yeni, M güncellenecek") ve onaydan sonra kaydeder. **Excel'e Aktar** tüm profilleri aynı sütunlarla dışa aktarır; dosya tekrar içe aktarılabilir.

Bir satır = bir profil; `name` ile eşleşen profil güncellenir. Listeler virgülle ayrılır; `size_prices` ve `size_costs` bedenlerle sırayla eşleşir (boş girdilere izin verilir).

| Sütun | Zorunlu | Açıklama |
| --- | --- | --- |
| `name`, `title_suffix`, `description`, `price` | evet | Ad, başlık eki, açıklama (`{design}`), baz fiyat ($) |
| `quantity`, `size_name`, `color_name` | hayır | Boşsa 999, Size, Color |
| `sizes`, `size_prices`, `size_costs` | hayır | Bedenler ve bedene özel fiyat / maliyet ($) |
| `light_colors`, `dark_colors` | hayır | Açık ve koyu renkler |
| `taxonomy_id`, `shipping_profile_id`, `return_policy_id`, `readiness_state_id`, `production_partner_ids` | hayır | Etsy kimlikleri (boşsa Ayarlar varsayılanı) |
| `materials`, `who_made`, `when_made`, `is_digital` | hayır | Malzemeler, `i_did`, `made_to_order`, TRUE/FALSE |
| `base_cost`, `buyer_shipping`, `notes` | hayır | Baz maliyet ($), alıcının ödediği kargo ($), not |

Bir profil silindiğinde o profille oluşturulmuş ilanlar silinmez; yalnızca profil bağlantısı kalkar.

## Google Drive

Tasarım görselleri (PNG) bu siteden yüklenir ve **kendi Google Drive hesabınızda** saklanır. Bağlantı bir **kullanıcı OAuth bağlantısıdır** ("Google ile Bağlan"); servis hesabı kullanılmaz (servis hesaplarının kişisel Drive'da depolama kotası yoktur, dosya sahibi olamazlar). İstenen izinler dardır: `https://www.googleapis.com/auth/drive.file` (uygulama yalnızca **kendi oluşturduğu** klasör ve dosyaları görür; Drive'ınızdaki diğer dosyalara erişemez) ile hesabı göstermek için `openid` ve `email`. Bağlanınca Drive'ınızın kökünde **Etsy Tasarımları** klasörü oluşturulur.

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
     - `https://jvs-etsy-tool.vercel.app/api/google/callback`
   - Oluşan **Client ID** ve **Client secret** değerlerini kopyalayın.
5. `.env` dosyasına yazın:

   ```env
   GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=GOCSPX-...
   GOOGLE_REDIRECT_URI=http://localhost:3000/api/google/callback
   ```

6. Uygulamayı yeniden başlatın, **Ayarlar → Google Drive → Google ile Bağlan**'a tıklayıp hesabınızı seçin ve izni onaylayın. Bağlantı kurulunca kartta hesabınız ve **Etsy Tasarımları** klasörü görünür; **Bağlantıyı test et** klasörü doğrular, **Bağlantıyı kes** erişimi kaldırır (Drive'daki dosyalar silinmez).

> Bağlantı sırasında "yenileme jetonu alınamadı" hatası çıkarsa [myaccount.google.com/permissions](https://myaccount.google.com/permissions) adresinden bu uygulamanın erişimini kaldırıp yeniden bağlanın.

### Google Picker (ana klasör / elle eklenen dosyaları seçme)

Uygulama yalnızca `drive.file` kapsamını kullandığı için, kendi oluşturmadığı klasör ve dosyalara ancak Google Picker ile siz seçince erişir (ör. **Ayarlar → Drive → Ana klasörü seç**). Bunun için:

1. OAuth istemcisiyle aynı Google Cloud projesinde **Google Picker API**'yi etkinleştirin.
2. **Credentials → API key** oluşturun; *HTTP referrers* kısıtına üretim alan adınızı (`https://jvs-etsy-tool.vercel.app/*`) ve `http://localhost:3000/*` adresini, *API restrictions* kısmına yalnızca **Google Picker API**'yi ekleyin.
3. Cloud console ana sayfasındaki **Project number** değerini alın.
4. Ortam değişkenleri (tarayıcıya gömülür, derleme sırasında okunur; Vercel'de Production + Preview + Development ve ardından yeniden dağıtım):

   ```env
   NEXT_PUBLIC_GOOGLE_PICKER_API_KEY=AIza...
   NEXT_PUBLIC_GOOGLE_CLOUD_PROJECT_NUMBER=123456789012
   ```

Bu değişkenler yoksa seçici düğmeleri devre dışı kalır.

### Vercel

**Project → Settings → Environment Variables** (Production) bölümüne `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` ve `GOOGLE_REDIRECT_URI=https://jvs-etsy-tool.vercel.app/api/google/callback` değerlerini ekleyin, ardından yeniden dağıtın (redeploy). Veritabanında yeni tablolar (`GoogleConnection`, `Section`, `Sku`, `SkuFile`) için `npm run db:migrate:turso` çalıştırmayı unutmayın (Niş/Tasarım tabloları kaldırıldı).

## Bölümler ve SKU'lar

**Bölüm**, Etsy mağazanızdaki bir *shop section*'dır (ör. Halloween). **SKU** ise bir tasarımdır (ör. `HAL-0001`); ön / arka / kol / diğer baskı dosyalarından oluşabilir. Arayüzde yalnızca "Bölüm" ve "SKU" kelimeleri kullanılır.

- `/bolumler`: bölüm tablosu (ad, kod, SKU sayısı, sıradaki SKU, Etsy ve Drive durumu). **Yeni Bölüm** ad (en fazla 24 karakter, Etsy sınırı) ve kodu (2-6 karakter, `A-Z0-9`; addan otomatik önerilir, ör. Halloween → `HAL`, Dog Mom → `DM`) alır. Bağlıysa Google Drive'da `Etsy Tasarımları/<Bölüm adı>` klasörü de oluşturulur; oluşamazsa bölüm yine kaydedilir ve satırdaki **Klasör oluştur** ile yeniden denenir.
- **Etsy'den eşleştir**: mağazanın bölümlerini Etsy'den OKUR (yalnızca GET) ve yerel bölümlerle önce Etsy kimliğine, sonra başlığa (büyük/küçük harf duyarsız) göre eşler; eşleşmeyen Etsy bölümleri yerel bölüm olarak oluşturulur. Etsy'de karşılığı olmayan yerel bölümler "Etsy'de yok" olarak kalır (Etsy'ye yazma şu an kilitlidir; bölümleri Etsy'ye gönderme sonraki fazdadır).
- **Düzenle / Sil**: yeniden adlandırma Drive klasörünü de günceller. Kod yalnızca ilk SKU oluşturulmadan önce değiştirilebilir. Yalnızca SKU'su olmayan bölüm silinir; Drive klasörü çöpe taşınır (kalıcı silinmez).
- **SKU kodu** `<BÖLÜM KODU>-<4 haneli sayı>` biçimindedir; numara her bölümde 1'den başlar ve silinse bile asla yeniden kullanılmaz (`HAL-0001`, `HAL-0002`...).
- Drive düzeni: `Etsy Tasarımları / <Bölüm> / <SKU kodu> / <dosyalar>`.
- `/bolumler/[id]`: bölümün SKU kartları (küçük resim, dosya rozetleri Ön/Arka/Kol, mürekkep tonu, satır içi ad düzenleme, listelendiği profiller; mürekkep filtresi ve arama). Dosyası yüklenmemiş SKU'larda **Taslak** rozeti görünür; başarısız/bekleyen dosyalar ayrı rozetle gösterilir. İlanı olmayan SKU **Sil** ile kaldırılabilir: Drive klasörü çöpe taşınır (kalıcı silinmez), SKU numarası yeniden kullanılmaz.

Her SKU'nun bir **mürekkep tonu** vardır (açık / koyu / her ikisi); profil renk uyumluluğu bunu kullanır. SKU durumu `draft` (dosya yok) veya `ready` (en az bir dosya yüklendi) olur.

## Tasarım Yükle

`/tasarim-yukle` sayfası çok sayıda baskı dosyasını (PNG, JPG, WEBP; dosya başına en fazla 100 MB, bir seferde en fazla 300 dosya) SKU'lara ve tasarımlara ayırıp **tarayıcıdan doğrudan Google Drive'a** yükler. Dosya baytları sunucumuzdan geçmez (Vercel'in ~4,5 MB istek sınırına takılmaz); sunucu yalnızca yükleme oturumunu açar ve bitince dosyayı Drive'dan doğrular. Google Drive bağlı değilse veya hiç Bölüm yoksa sayfa uyarı gösterir ve yükleme kapalıdır.

### Veri modeli: SKU > tasarımlar > dosyalar

- **SKU** (ör. `CHR-0001`) bir Bölüm için ayrılır; numaralar asla yeniden kullanılmaz. Uygulamadaki adı SKU kodudur; yüklenen dosyanın özgün adı yalnızca bilgi olarak saklanır.
- Bir SKU, **1..N numaralı tasarım** içerir (Etsy'deki "design variations"; ör. aynı SKU'da 10 farklı tasarım). Tek tasarımlı SKU'lar da `- 1` kullanır.
- Her tasarımın kendi **mürekkep tonu** vardır: **Koyu tişört için** (açık mürekkep), **Açık tişört için** (koyu mürekkep) veya **Her ikisi**. Ton yalnızca üst veridir; SKU kodunda, dosya adında veya klasör adında asla geçmez. SKU'nun `inkTone` alanı türev özettir: tüm tasarımlar aynı tondaysa o ton, karışıksa `any`; tasarımlar değişince yeniden hesaplanır (Mockup bu özeti kullanır).
- Her tasarımda zorunlu bir **ön**, isteğe bağlı bir **arka** ve bir **kol** dosyası vardır.

### Drive düzeni ve dosya adları

`Etsy Tasarımları / <Bölüm> / <SKU kodu> /` klasöründe dosya adları otomatik üretilir (uzantı küçük harfle korunur):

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

SKU'lar sunucuya gruplar halinde (en çok 25 SKU / 160 dosya) hazırlattırılır; dosyalar aynı anda en fazla 3 tane olacak şekilde yüklenir. Dosya başına ilerleme çubuğu, SKU durumu (Bekliyor / Yükleniyor / Tamam / Hata) ve genel ilerleme gösterilir; yükleme sürerken sayfayı kapatmaya çalışırsanız tarayıcı uyarır. Yüklenen her dosya sunucuda doğrulanır (Drive'da var, beklenen SKU klasöründe, boyutu eşleşiyor); SKU, **her tasarımının ön dosyası yüklenince** `ready` olur. Başarısız dosyada **Tekrar dene** aynı kayıt için yeni bir yükleme oturumu açar. Bitince her SKU kodu tasarım sayısıyla özetlenir ve SKU sayfasına bağlanır. Bu sayfa yalnızca Google Drive ile konuşur, Etsy'ye hiçbir şey yazmaz.

### SKU sayfası (yükleme sonrası düzenleme)

Bölüm sayfasındaki SKU kartı (`/bolumler/<bölüm>/sku/<sku>`) tasarımları küçük resimleriyle listeler (başlık SKU kodu, altyazı "N tasarım"):

- **Mürekkep tonu** anında kaydedilir ve SKU'nun türev tonu yeniden hesaplanır.
- **Yukarı/aşağı** tasarımları yeniden sıralar: numaralar 1..N olarak bitişik kalır ve Drive dosyaları yeni numaralara göre yeniden adlandırılır (ad çakışmasın diye önce geçici ada, sonra son adına). Veritabanı gerçek kaynaktır; Drive yeniden adlandırması başarısız olursa uyarı gösterilir.
- **Tasarımı sil**: Drive dosyaları çöpe taşınır (kalıcı silme yok), kalan tasarımlar yeniden numaralanıp adlandırılır. SKU'nun tek tasarımı veya ilanı varsa silinemez.
- **Tasarım ekle**: aynı tarayıcı-Drive akışıyla N+1... numaralı yeni tasarımlar yükler.
- **SKU'yu sil**: ilanı olmayan SKU'nun Drive klasörü çöpe taşınır; SKU numarası yeniden kullanılmaz.

## Mockup (taslak oluşturma)

`/mockup` sayfası bölüm, SKU ve profil seçimini tek sayfada üç adımda birleştirir ve seçilen her SKU × profil çifti için yerel bir **taslak ilan** oluşturur. Seçili bölüm `?section=` adres parametresinde tutulur.

1. **Bölüm**: aktif bölümler (hazır SKU sayısı). Bölüm yoksa Bölümler sayfasına yönlendirilirsiniz.
2. **SKU'lar**: bölümün yalnızca durumu "hazır" olan (dosyası yüklenmiş) SKU'ları. Ad/SKU araması, mürekkep filtresi, "Tümünü seç" / "Seçimi temizle" ve "Tüm profillerle listelenmişleri gizle" seçeneği vardır. Her kartta SKU'nun listelendiği profiller rozet olarak görünür.
3. **Profiller**: aktif profiller (fiyat aralığı, açık/koyu renk ve beden sayısı). Birden fazla seçilebilir.

**Özet** kartı "N SKU × M profil = K kombinasyon" toplamını, zaten var olan (atlanacak) çiftleri, renk uyumsuzluğu nedeniyle atlanacakları ve oluşturulacak taslak sayısını gösterir. **Taslakları Oluştur** düğmesi:

- Her çift için ilan `skuId` + `profileId` ile kaydedilir ve `sectionId` SKU'nun bölümüdür; aynı çift zaten varsa atlanır (benzersizlik veritabanında da zorunludur).
- İlan SKU'su `<SKU KODU>-<PROFİL KODU>` olur (ör. `HAL-0001-CCT`, en fazla 32 karakter, yalnızca `A-Z0-9-`); aynı SKU'lu ilan varsa `-2`, `-3`... eklenir. Başlık, açıklama, bedenler ve SKU'nun mürekkep tonuna uygun renkler profilden alınır.
- Taslaklar yalnızca yerel veritabanında oluşturulur; Etsy'ye gönderilmez. Sonuç kartındaki **Toplu Düzenle'de aç** düğmesi, eşitlenmemiş ilanları (`/bulk?filter=unsynced`) açar.

Bir çağrıda en fazla 100 SKU, 10 profil ve 500 kombinasyon işlenir. Görsel üretimi ve yapay zeka ile ilan görselleri sonraki fazlarda eklenecektir; bu fazda ilanlar görselsiz taslak olarak oluşur.
