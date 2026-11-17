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

3. Şemayı Turso'ya uygulayın. Prisma'nın Turso'ya doğrudan migrasyon komutu yoktur, bu yüzden şemadan SQL üretip Turso shell ile çalıştırırsınız. Prisma 7 CLI'da `--to-schema` bayrağı kullanılır:

   ```bash
   npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script > migration.sql
   turso db shell etsy-listeleme < migration.sql
   ```

   Yeni bir şema değişikliğinde aynı komutla farkı alırsınız, ancak `--from-empty` yerine mevcut şemayla karşılaştırma yapılmalıdır. Bu yüzden ilk kurulumdan sonra değişiklikleri `npm run db:migrate` ile yerelde oluşturup `prisma/migrations` klasöründeki SQL dosyasını `turso db shell` ile uygulamanız daha güvenlidir. `migration.sql` geçici bir dosyadır, git'e eklemeyin.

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

Profil, bir ürün tipinin (ör. Comfort Colors tişört, Gildan tişört, sweatshirt, çocuk) Etsy ilanı için gereken her şeyini tutar: başlık eki, açıklama şablonu, baz fiyat, bedenler (beden başına fiyat/maliyet), açık ve koyu renkler, Etsy ayarları (kategori, kargo, iade, hazırlık süresi, üretim ortağı, who/when made, malzemeler) ve maliyet bilgisi. Sonraki fazlarda **Niş**'ler (Drive alt klasörleri) ve **Tasarım**'lar (klasördeki PNG dosyaları) ile birleştirilerek taslak ilanlar üretilecektir; veri modeli (`Niche`, `Design`, ilanda `profileId` / `nicheId` / `designId`) şimdiden hazırdır.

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

Tasarımlar (PNG) Google Drive'dan okunur. **Kök klasörün doğrudan alt klasörleri niştir** (Halloween, Teacher, Dog Mom...), nişin içindeki görseller tasarımdır. Erişim bir **servis hesabıyla ve salt okunurdur**; uygulama Drive'da hiçbir şeyi değiştirmez.

### Kurulum

1. [Google Cloud Console](https://console.cloud.google.com/)'da yeni bir proje oluşturun.
2. **APIs & Services → Library** bölümünde **Google Drive API**'yi etkinleştirin.
3. **IAM & Admin → Service Accounts** → **Create service account** ile bir servis hesabı oluşturun (rol vermeniz gerekmez).
4. Servis hesabını açın → **Keys → Add key → Create new key → JSON**. Bir `.json` dosyası inecek; gizli tutun, depoya eklemeyin.
5. JSON'daki değerleri ortam değişkenlerine kopyalayın:
   - `client_email` → `GOOGLE_SERVICE_ACCOUNT_EMAIL`
   - `private_key` → `GOOGLE_PRIVATE_KEY` (çift tırnak içinde, satır sonları `\n` olarak kalacak şekilde, tek satır):

   ```env
   GOOGLE_SERVICE_ACCOUNT_EMAIL=etsy-drive@proje-adi.iam.gserviceaccount.com
   GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----\n"
   ```

6. Drive'da tasarımlarınızın bulunduğu **kök klasöre** sağ tıklayın → **Paylaş** → servis hesabının e-postasını **Görüntüleyen** olarak ekleyin. (E-postayı Ayarlar → Google Drive kartından kopyalayabilirsiniz.)
7. Uygulamayı yeniden başlatın, **Ayarlar → Google Drive**'da kök klasörün bağlantısını (veya kimliğini) yapıştırıp **Kaydet**'e basın, ardından **Nişleri ve tasarımları senkronize et**'e tıklayın. Nişler `/niches` sayfasında listelenir.

### Vercel

**Project → Settings → Environment Variables** bölümüne `GOOGLE_SERVICE_ACCOUNT_EMAIL` ve `GOOGLE_PRIVATE_KEY` değerlerini ekleyin. `GOOGLE_PRIVATE_KEY`'i JSON'daki gibi `\n` içeren tek satır olarak yapıştırın (tırnaklar isteğe bağlıdır; `\n` kaçışları uygulama tarafından satır sonuna çevrilir). Kaydettikten sonra yeniden dağıtın (redeploy).

### Klasör düzeni ve mürekkep tonu

- Nişin klasöründeki görseller tasarım olur. Tasarımın adı dosya adından temizlenerek üretilir (`spooky-cat_final_v2.png` → "Spooky Cat"); sonradan elle değiştirdiğiniz ad senkronizasyonda ezilmez.
- **Mürekkep tonu** hangi renk kıyafetlere uygun olduğunu belirler: *açık mürekkep* → koyu kıyafetler, *koyu mürekkep* → açık kıyafetler, *her ikisi* → hepsi. Ton şöyle belirlenir:
  - Nişin içinde `light`, `açık` veya `white ink` adlı alt klasördeki görseller **açık**; `dark`, `koyu` veya `black ink` adlı alt klasördekiler **koyu** mürekkeptir (büyük/küçük harf fark etmez). Diğer alt klasörler yok sayılır.
  - Alt klasör yoksa dosya adındaki ipucu kullanılır: `light` / `white` → açık, `dark` / `black` → koyu (ör. `ghost_white.png`). Hiçbiri yoksa "her ikisi".
  - Tonu nişin sayfasında kart üzerinden elle de değiştirebilirsiniz; yeniden senkronizasyon, dosya açık/koyu alt klasöre taşınmadıkça seçiminizi korur.
- Drive'dan silinen bir tasarıma bağlı ilan yoksa listeden kaldırılır; ilan varsa **Eksik** rozetiyle saklanır. Drive'dan silinen nişler silinmez, **Pasif** olur.

## Mockup (taslak oluşturma)

`/mockup` sayfası niş, tasarım ve profil seçimini tek sayfada üç adımda birleştirir ve seçilen her tasarım × profil çifti için yerel bir **taslak ilan** oluşturur. Seçili niş `?niche=` adres parametresinde tutulur.

1. **Niş**: aktif nişler (tasarım sayısı, son senkronizasyon). Niş yoksa Nişler ve Ayarlar (Drive kurulumu) sayfalarına yönlendirilirsiniz.
2. **Tasarımlar**: nişin eksik olmayan tasarımları. Tasarım adı/mürekkep filtresi ve arama, "Tümünü seç" / "Seçimi temizle" ve "Tüm profillerle listelenmişleri gizle" seçeneği vardır. Her kartta tasarımın listelendiği profiller rozet olarak görünür.
3. **Profiller**: aktif profiller (fiyat aralığı, açık/koyu renk ve beden sayısı). Birden fazla seçilebilir.

**Özet** kartı "N tasarım × M profil = K kombinasyon" toplamını, zaten var olan (atlanacak) çiftleri, renk uyumsuzluğu nedeniyle atlanacakları (ör. "açık mürekkepli tasarım, profilde koyu renk yok") ve oluşturulacak taslak sayısını gösterir. **Taslakları Oluştur** düğmesi:

- Her çift için ilan `designId` + `profileId` ile kaydedilir; aynı çift zaten varsa atlanır (benzersizlik veritabanında da zorunludur).
- İlanın başlığı, açıklaması, bedenleri ve tasarımın mürekkep tonuna uygun renkleri profilden alınır; SKU otomatik üretilir (`<PROFİL KODU>-<TASARIM>-<4 haneli karma>`, en fazla 32 karakter, yalnızca `A-Z0-9-`).
- Taslaklar yalnızca yerel veritabanında oluşturulur; Etsy'ye gönderilmez. Sonuç kartındaki **Toplu Düzenle'de aç** düğmesi, eşitlenmemiş ilanları (`/bulk?filter=unsynced`) açar.

Bir çağrıda en fazla 100 tasarım, 10 profil ve 500 kombinasyon işlenir. Görsel üretimi ve yapay zeka ile ilan görselleri sonraki fazlarda eklenecektir; bu fazda ilanlar görselsiz taslak olarak oluşur.
