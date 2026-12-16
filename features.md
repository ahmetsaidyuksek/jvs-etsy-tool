# Etsy-Tool özellikleri

Bu uygulama, Etsy mağazası için tişört ve benzeri baskılı ürün ilanlarını hazırlar ve Etsy'ye **taslak** olarak gönderir. Akış kısaca şöyledir: **Liste üret** sihirbazı (Drive'daki tasarımların bölümünü seç ya da sıfırdan tasarım at → mockup üret → otomatik başlık/etiket → Etsy'ye taslak gönder). Sonrasında ilanları yönet.

Adım adım kullanım için bkz. [how-to-use.md](how-to-use.md). Kurulum ve ortam değişkenleri [README.md](README.md) dosyasında.

---

## Görünüm, dil ve gezinme

- **Atölye teması:** sıcak tonlu, sade bir arayüz; açık ve koyu mod (üstteki tema düğmesi, tercih hatırlanır).
- **Dil değiştirici (TR / EN / DE):** üst çubukta. Arayüz Türkçe, İngilizce ve Almanca çalışır; tercih çerezde saklanır. Almanca terimler: *Inserat* (ilan), *Abschnitt* (bölüm), *Papierkorb* (silinenler). Gizli `/admin` paneli ve veritabanına yazılmış eski günlük kayıtları Türkçe kalır.
- **Kenar çubuğu:** açılır-kapanır gruplar ve alt başlıklar; açık/kapalı durum bu tarayıcıda hatırlanır, bir sayfaya gidince o sayfanın grubu ve alt başlığı kendiliğinden açılır. Sol üstteki düğmeyle **daraltılır** (yalnızca ikonlar, üzerine gelince ad görünür; tercih hatırlanır). Mobil menü aynı yapıdadır.
  - **Ana sayfa** (Yapılacaklar).
  - **Liste:** Liste üret, İlanlar.
  - **Listeleme:** *Tasarımlar* (Bölümler, Tasarım yükleme, Boşluk kırp), *Ürün ayarları* (Profiller, Renkler, Katalog, Mockup şablonları).
  - **Niş ve tasarım:** *Niş* (Niş takvimi, Niş bulucu), *Tasarım stüdyosu* (Prompt üretici, Tasarım üret, Tasarım temizle), *Kişiselleştirme* (Set ve kişiselleştirme, Kişiselleştirme şablonları).
  - **Hesap** (sol altta sabit; liste üstünde kaydırılır): tıklayınca yukarı açılan menü: Silinenler, Günlük, Ayarlar ve **Çıkış yap**. Daraltılmış menüde ikon olarak durur.
- **Üst çubuk:** arama (Ctrl+K), **bildirim zili**, dil, tema. Çıkış düğmesi üst çubuktan kaldırıldı (sol menüde).
- **Bildirim zili:** iki bölüm.
  - **Kurulum:** eksik kurulum adımları (Etsy ve Drive bağlantısı, Drive ana klasörü, klasör seçici, `CRON_SECRET`, varsayılan kargo / iade / hazırlık süresi / kategori, ilk bölüm, aktif profil, mockup şablonu, katalog renkleri). Tıklayınca ilgili ayar açılır; isteğe bağlı adımlar rozete sayılmaz.
  - **Bildirimler:** yeni sipariş (Etsy'den yalnızca okunur; alıcı adı/adresi saklanmaz; açıkken 5 dakikada bir ve gece), Etsy'den gelen yeni / değişen / bulunamayan ilanlar (senkron), Etsy'ye gönderim hatası, gece senkron kontrolü sorunları, Drive yedeği hatası, Liste üret ile gönderilen taslaklar. Rozet = okunmamış bildirim + eksik zorunlu kurulum adımı. "Tümünü okundu yap", "Temizle"; 60 gün saklanır (`Notification` tablosu).
- **Ctrl+K:** SKU, ilan, bölüm, profil ve sayfa arar.

---

## Güvenlik kuralları (her yerde geçerli)

- **Mağazadan içe aktarılan ilanlar ve bölümler kalıcı olarak salt okunurdur.** Uygulama bunları Etsy'de asla güncellemez ya da silmez. "Uygulamadan kaldır" yalnızca yerel kaydı siler.
- **Yalnızca uygulamanın oluşturduğu ilanlar** Etsy'ye gönderilebilir.
- **Yayınlama kapalıdır:** yeni ilanlar Etsy'ye her zaman **taslak** gider. Yayına almayı Etsy panelinden sen yaparsın.
- Kilitler kodda tek yerde durur: `src/lib/etsy/write-guard.ts` (yazma açık, toplu gönderim açık, yayınlama kapalı) ve `src/lib/etsy/ownership.ts` (sahiplik kilidi).
- **Senkronlar Drive'da hiçbir dosyayı silmez.** Her senkron önce bir önizleme gösterir; yalnızca işaretlediğin maddeler uygulanır.
- **Drive'dan elle sildiğin dosyaların kayıtları** senkronda "Veritabanından silinecek" olarak işaretli gelir ve uygulayınca veritabanından silinir. Ön dosyası silinen tasarım tümüyle silinir ve kalan tasarımlar yeniden numaralanır. Son tasarımı giden SKU, ilanı yoksa SKU olarak da silinir.
- **Senkron kontrolleri ve çeviri özellikleri Etsy'den yalnızca okur** (ilan çevirileri hariç: bunlar yalnızca uygulamanın kendi ilanlarına, ilan gönderilirken yazılır).

---

## Ana sayfa / Yapılacaklar (`/`)

Önceki Panel'in yerini alan **Yapılacaklar** kutusudur: yapılması gerekenler öncelik sırasıyla, ilgili sayfaya götüren bağlantılarla listelenir.

- **Kategoriler:** Sezonlar (hazırlık zamanı gelmiş ama ilanı az sezon), İlanlar (gönderim hatası, yayına engel sorun, hiç gönderilmemiş / değişmiş), Mockup (ilanı ya da mockup'ı olmayan SKU'lar, boş mockup'ı eksik renkler), Bağlantılar (Etsy/Drive, `CRON_SECRET`), Sağlık (gece kontrolünün bulduğu senkron sorunları).
- Sorun yoksa "Her şey yolunda" görünür.

## Liste üret (`/yeni-urun`)

Tasarımdan taslak ilana tek sayfalık akış. Üstte adım çubuğu: **1 Tasarım seç (ya da Sıfırdan tasarım at) → 2 Mockup → 3 Metin → 4 İncele ve gönder.**

- **1 Tasarım seç (ilk ekran):** Drive'a yüklenmiş tasarımların **bölümleri** kart olarak listelenir: hazır tasarım sayısı, **ilanı olmayan** tasarım sayısı, son 4 tasarımın önizlemesi, bölüm araması ve "Yalnızca ilanı olmayanlar" süzgeci. Bölüme tıklayınca Mockup adımı o bölümle açılır ve ilanı olmayan tasarımlar seçili gelir. Tasarımı olmayan bölüm yükleme ekranını açar. **Sıfırdan tasarım at** düğmesi eski yükleme ekranını (`?step=upload`) açar.
- **3 Metin — otomatik başlık ve etiket:** bölüm adından arama ifadesi çıkarılır (kod/sayı ekleri atılır); Niş bulucu ile Etsy'nin herkese açık araması **yalnızca okunur** (bölüm başına en fazla 3 istek, 6 saat önbellek) ve o nişte en çok kullanılan etiketler (en az %4) ile başlıklardaki sık ifadeler alınır; etiket kütüphanesi (bölüm + profil) ile birleştirilir. Başlık: "Niş İfadesi Ürün, Rakip ifade, ..., Gift" (≤ 140 karakter, tekrar eden sözcük yok). Etiketler: mevcut → kütüphane → niş ifadesi → rakip etiketleri (≤ 13, her biri ≤ 20 karakter). Yapay zekâ yok. Başlıklar boşsa ya da SKU koduysa açılışta kendiliğinden doldurulur; kaydetmeden hiçbir şey değişmez. Etsy araması yapılamazsa yalnızca bölüm adı ve kütüphane kullanılır.
- **Kaydet ve Etsy'ye taslak gönder:** metinleri kaydeder, inceleme adımını açar ve **hazır, henüz gönderilmemiş TASLAK** ilanları onay penceresi beklemeden gönderir (yayındaki ilanlar ve kritik sorunlu ilanlar gönderilmez; hiçbir şey yayınlanmaz). Bitince bildirim yazılır.

Eski ayrıntılar: Durum adreste tutulur (`?step=`, `section`, `skus`, `listings`); sayfa yenilense ya da bağlantı paylaşılsa kaldığın yerden devam edilir. Eski `/tasarim-yukle` adresi bu sihirbaza yönlenir.

- **1 Yükle:**
  - Dosyalar (PNG/JPG/WEBP, dosya başına en fazla 100 MB, bir seferde en fazla 300 dosya) **tarayıcıdan doğrudan Drive'a** yüklenir.
  - **Klasör sürükle** ya da **Klasör seç:** dosyalar adlarındaki eklere göre tasarımlara ve rollere ayrılır (`_front/_back/_sleeve`, `ön/arka/kol` vb.). "Her alt klasör ayrı SKU" seçeneği vardır; 30'dan fazla tasarım otomatik olarak birden çok SKU'ya bölünür.
  - **Gruplamayı düzenleme:** birleştir, ayır, taşı, sırala, rol değiştir.
  - **Otomatik kontroller** (tarayıcıda): mürekkep tonu önerisi (açık / koyu / her ikisi), kalite (çözünürlük ve baskı boyutu), şeffaf kenar kırpma, kopya tespiti ("Yine de yükle" seçeneğiyle).
  - **Tişört önizlemesi:** her tasarım koyu ve açık zeminde gösterilir.
  - Başarısız dosyalar **Tekrar dene** ile yeniden yüklenir. Bitince "Devam: Mockup" yüklenen SKU'larla 2. adımı açar.
- **2 Mockup:** SKU'lar önceden seçili gelir. Profiller akıllı seçilir: o bölümde en son kullanılanlar, yoksa bölümdeki ilanlarda kullanılanlar, yoksa tek aktif profil. **Üret ve Drive'a yükle** tek düğmeyle çizer, varsayılan kurallarla (ana görsel önce) görselleri seçer, Drive'a yükler ve taslak ilanları oluşturur. **Ayrıntılı seçim** açılırsa tüm ızgara görünür ve görselleri elle seçersin. Yarıda kalırsa "Kaldığı yerden devam et" yalnızca bitmemiş çiftleri işler.
- **3 Metin:** yeni taslak ilanların tablosu: başlık, etiket sayısı, şablondan çözülmüş açıklama önizlemesi. Başlık ve etiketler satır içinde düzenlenir; **toplu başlık kalıbı** (`{sku}`, `{section}`, `{colors}` ... kodları) ve **Kütüphaneden etiket ekle** vardır. Yapay zekâ yoktur; metinler profil şablonu ve etiket kütüphanesinden gelir.
- **4 İncele ve gönder:** ilan başına yayına hazırlık özeti, **Deneme** ve **Etsy'ye taslak olarak gönder**. Kritik sorunlu ilanlar gönderilmez. Bitince İlanlar'da bu ilanlara (`/listings?ids=...`) ve "Liste üret"e yeniden bağlantı çıkar.

## İlanlar (`/listings`)

Tek sayfa, iki görünüm: **Liste** ve **Tablo** (`?view=table`). Eski `/bulk` adresi (Toplu Düzenle sayfası) `/listings?view=table`'a yönlenir. Filtre çubuğu (arama, senkron, durum, kaynak, bölüm, profil, hazırlık, Ads, Etsy'de yok) ve seçim iki görünümde de ortaktır; seçili ilanlar için Etsy'ye gönder, toplu değişiklik, kopyala ve sil her iki görünümde kullanılabilir. Başlıkta tek ana eylem **Liste üret**; senkron, içe aktarma, Excel'e aktarma ve şablon "…" menüsündedir. Listede her ilan için **hazırlık** ve **SEO puanı** rozetleri görünür.

- **Tüm listeleri senkron et:** Etsy'den ilanları okur. Yeni içe aktarılanları ekler, içe aktarılanları günceller, uygulama ilanlarının yalnızca durumunu yeniler. Etsy'de artık bulunmayanları işaretler. **Etsy'ye hiçbir şey yazmaz.**
- **İlan detayı (`/listings/[id]`):** sekmeler: Temel bilgiler, Etiketler ve malzemeler, Kategori ve Etsy ayarları, Varyasyonlar, Görseller; ek olarak **Yayına hazırlık**, **SEO**, **Çeviriler**, **Etsy Ads** ve (varsa) **Profil kilitleri**.
  - Başlık, açıklama, etiketler, malzemeler, kategori ve kategori özellikleri, kargo, iade, hazırlık süresi.
  - **Genel varyasyonlar:** en fazla 3 varyasyon (ör. Size, Color, Style), açılır-kapanır paneller. Fiyat kipi *Değişmez* / *<varyasyon>'a göre* / *Tüm kombinasyonlar*; 2B kombinasyon tablosu (3. varyasyon varsa sekmeler), her kipte kombinasyon aç/kapat. Ürün sınırı 3 varyasyonda 2500 (fiyat tüm kombinasyonlara bağlıysa 400), diğerlerinde 400. İsteğe bağlı değer başına adet/SKU. İçe aktarılan ilanlarda salt okunur.
  - Görseller ve video sırası, kişiselleştirme.
  - **Ads anahtarı:** ilanın Etsy Ads'te olup olmadığını yerelde takip eder ve Etsy Ads sayfasına bağlantı verir. Etsy'nin Ads API'si olmadığı için Etsy'deki ayarı sen değiştirirsin.
  - **Deneme: Etsy'ye ne gidecek?** Hiçbir şey göndermeden Etsy'ye gidecek isteğin tamamını gösterir.
  - **Kaydet ve Etsy'ye Gönder:** ilk gönderimde Etsy'de yeni taslak oluşturur, sonrakilerde aynı taslağı günceller.
  - Profile bağlı ilan, profil değişince güncellenir. İlanda elle değişiklik yapınca ilan profilden kopar; **Profile geri bağla** ile yeniden bağlanır.

### Tablo görünümü (`/listings?view=table`)

- Excel benzeri tablo: hücre düzenleme, klavyeyle gezinme, Excel'den kopyala-yapıştır.
- `.xlsx` / `.csv` içe aktarma (şablon indirilebilir) ve Excel'e dışa aktarma. Dosya başlıkları ve sütun anahtarları dil seçiminden bağımsızdır.
- **Toplu Değişiklik:** fiyat (sabit / yüzde / tutar, .99 yuvarlama), adet, etiket, kategori, durum, kargo, iade.
- Varyasyon sütunları: `variation_1..3_name/values` (en fazla 3 varyasyon; fiyat yalnızca 1. varyasyonda, `variation_1_prices`). Kombinasyon bazlı fiyat ilan sayfasında girilir.
- **Seçilenleri Etsy'ye Gönder:** aynı anda 2 ilan gönderilir. İptal edilebilir; hatalılar **Hatalıları tekrar dene** ile yeniden gönderilir.
- **Sütunlar** menüsüyle sütun gizleme/gösterme.

## SEO puanı

- Her ilan için 0–100 arası, **kural tabanlı** puan (yapay zekâ yok): başlık uzunluğu ve kelime sayısı, etiketler (sayı, tekrar, başlıkla örtüşme), açıklama, görsel sayısı, video, kategori özellikleri, malzeme ve çeviriler.
- Listede renkli rozet, ilan sayfasında **SEO** sekmesi (öneri listesi), Yapılacaklar'da düşük puanlılar.
- Şablon kodları çözülmüş metin üzerinden hesaplanır. İçe aktarılan ilanlarda bilinmeyen ölçütler puana katılmaz.

## Etsy çevirileri (yalnızca Almanca)

- **Etsy ilan çevirileri Türkçeyi desteklemez**; bu yüzden uygulama Etsy'ye yalnızca **Almanca** çeviri gönderir. Diğer diller yalnızca yerelde, bilgi amaçlı tutulur.
- **Profil → çeviri şablonları:** profilde Almanca başlık eki, açıklama şablonu ve etiketler tanımlanır.
- **İlan → Çeviriler sekmesi:** profil şablonundan otomatik oluşturulan çeviri gösterilir; elle düzenlenebilir. İlan Etsy'ye gönderilirken çeviriler de gönderilir (ilk kez `POST`, sonra `PUT`). Otomatik (yapay zekâ) çeviri yoktur.
- Yalnızca uygulamanın kendi ilanlarında çalışır; içe aktarılan ilanlarda çeviri sekmesi yoktur.

## Profiller (`/profiles`)

Profil, bir ürün tipinin (ör. Comfort Colors tişört) ilan şablonudur. Profil adı ilanlarda hiçbir zaman görünmez. Profil düzenleyici **4 adımdır** (Ürün, Varyasyon ve fiyat, Etsy ayarları, Mockup ve medya) ve yanında canlı **hazırlık paneli** vardır; profil listesi kart düzenindedir.

- **Temel bilgiler:** başlık eki, İngilizce açıklama şablonu, adet, not, aktif/pasif.
- **Şablon kodları:** Başlık ve açıklamada kullanılabilir. Etsy'ye gönderim anında canlı olarak doldurulur; şablon ilanda olduğu gibi kalır, önizlemede doldurulmuş hâli görünür.
  - Kodlar: `{title}` `{sku}` `{design}` `{section}` `{designs}` `{colors}` `{sizes}` `{price}` `{min_price}`; boş ürün modeli seçiliyse ayrıca `{size_chart}` `{fabric}` `{brand}` `{care}` (bkz. Katalog).
  - Açıklama sınırı 13.000 karakterdir.
- **Varyasyonlar (en fazla 3):** her varyasyonun adı ve sıralı değer listesi vardır; en fazla biri **renk** olarak işaretlenir. Renk değerleri *açık* ya da *koyu* olarak işaretlenir. Açık mürekkepli tasarımlar yalnızca koyu kıyafetlere, koyu mürekkepliler yalnızca açık kıyafetlere gider.
- **Fiyat neye göre değişsin** (Etsy'deki gibi): *Değişmez*, *<varyasyon adı>'na göre* (her varyasyon için), *Tüm kombinasyonlar*. Maliyet de aynı kipi izler.
- **Birleşik fiyat tablosu:** satırlar 1., sütunlar 2. varyasyon; 3. varyasyon varsa her değeri için sekme (+ "Tümü"). Her hücreye fiyat girilebilir, her kombinasyon açılıp kapatılabilir. Satır ve sütun başlıkları altındaki tüm hücrelere toplu fiyat yazar. Öncelik: kombinasyon > 1. varyasyon değeri > 2. > 3. > baz fiyat. Kip değişince kullanılmayan fiyatlar silinmez, saklanır.
- **Maliyet ve kâr:** Etsy ücretleri düşülmüş net kâr ve marj. Ücret oranları Ayarlar'dan değiştirilir.
- **Etsy ayarları:** kategori ve kategori özellikleri, kargo profili, iade politikası, hazırlık süresi, üretim ortakları, who/when made, malzemeler. Boş kalanlar için Ayarlar'daki varsayılanlar kullanılır.
- **Kişiselleştirme:** çok tasarımlı SKU'larda alıcı tasarımı seçer. Etsy açılır listeyi reddederse otomatik olarak İngilizce tek metin sorusuna geçilir: "Design number" / "Enter the design number (1-N)".
- **Medya ve boş mockup eşleştirme:** sabit fotoğraf/video; global **Mockup şablonları** kütüphanesinden her renge mockup bağlama (otomatik eşleştir, süzgeçli ekle, sıralama, **ana görsel yıldızı**), tişört türü ↔ beden kuralı. Eksik renkler uyarılır. Bağlantılar anında kaydedilir; profil kopyalanırken de taşınır.
- **Baskı kutusu düzenleyicisi** (Mockup şablonları sayfasında): taşıma, boyutlandırma, **döndürme**, **4 köşe perspektif**, kutu başına **gölge** ve **kırışıklık**, örnek tasarımla canlı önizleme, **Otomatik bul** (göğüs bölgesi önerisi).
- **Çeviri şablonları:** Almanca başlık/açıklama/etiket şablonu (bkz. Etsy çevirileri).
- **Değişiklikleri ilanlara yay:** profil kaydedilince bağlı ilanlara neyin değişeceği önizlenir. Bağlı ilanlar profil sayfasında listelenir.
- **İçe/dışa aktarma** (`.xlsx`/`.csv`): en fazla 3 varyasyon kayıpsız taşınır (`variation_N_*`, `price_vary_on`, `combo_prices`, `combo_costs`, `disabled_combos`; ayrıntı README ve şablonun Rehber sayfasında). Eski beden/renk sütunlu dosyalar aynen içe aktarılır.

## Katalog: Bölümler (`/bolumler`)

- **Bölüm,** Etsy'deki shop section'dır. Her bölümün 2–6 harflik bir kodu vardır (ör. Halloween → `HAL`). Bölüm başına bir **etiket kütüphanesi** tutulur.
- **SKU** kodu `HAL-0001` biçimindedir. Silinen SKU'ların numaraları önce doldurulur (ör. 7 silinmişse yeni SKU 7 olur, sonraki 11'den devam eder); bölüm boşalırsa 1'e döner. Bir SKU 1..N tasarım içerir; her tasarımın bir ön dosyası ve isteğe bağlı arka/kol dosyası olur.
- **Drive düzeni:** `<ana klasör> / <Bölüm> / <SKU> / CHR-0001 - 1.png`, `... - 1 - arka.png`, `... - 1 - kol.png`.
- **Bölüm sayfası:** SKU kartları, mürekkep filtresi ve arama.
- **SKU sayfası** (`/bolumler/[id]/sku/[skuId]`): tasarımları yeniden sıralama (Drive dosyaları da yeniden adlandırılır), tasarım ekleme/silme (silinenler çöpe gider), mürekkep tonu, dosyayı **Değiştir** (kalite ve kopya kontrolleriyle), arka/kol dosyası, notlar, üretilen mockup'lar, **Başka bölüme taşı** (SKU yeni numara alır; Drive klasörü ve dosya adları güncellenir; önce önizleme gösterilir).
- Yeni bölümler, ilk ilanları gönderildiğinde Etsy'de otomatik oluşturulur.

## Katalog: Niş takvimi (`/bolumler/takvim`)

ABD Etsy bayramları, farkındalık/miras ayları, meslek haftaları ve yaşam sezonları için **ne zaman tasarlayacağını, ilanların ne zaman yayında olması gerektiğini, son sipariş gününü ve alıcıların aradığı nişleri** gösterir. Kenar çubuğunda Katalog → Niş takvimi.

- **36 dönem:** Yılbaşı, Siyahi Tarihi Ayı, Super Bowl, Sevgililer Günü, Mardi Gras (Paskalya − 47 gün), Kadın Tarihi Ayı, St. Patrick's, Otizm Kabul Ayı, Paskalya, Dünya Günü, Ruh Sağlığı Ayı, Cinco de Mayo, Öğretmenler Haftası, Hemşireler Haftası (6-12 Mayıs), Anneler Günü, Mezuniyet, Memorial Day, Pride, Yaz tatili/aile gezileri, Babalar Günü, Juneteenth, 4 Temmuz, Okula dönüş, Futbol sezonu (Game Day), Labor Day, Büyükanne-Büyükbaba Günü (Labor Day'den sonraki Pazar), Hispanik Miras Ayı, Sonbahar, Meme Kanseri Farkındalık Ayı, Halloween, Ölüler Günü, Gaziler Günü, Şükran Günü, Black Friday, Hanuka (2024-2035 tablo, sonrası 10 Aralık) ve Noel. Tarihler her yıl kurala göre hesaplanır.
- **Kategori:** Bayram / özel gün, Farkındalık / miras, Meslek / okul, Yaşam / sezon. Süzgeç düğmeleri ve "Yalnızca şu an etkin olanlar" (`?cat=…&active=1`).
- **Son tarihler (`src/lib/niche/deadlines.ts`):** *Tasarıma başla* (etkinlik − hazırlık süresi), *İlanlar yayında* (etkinlik − dönem başına yayın süresi; ör. Noel 50, Halloween 40, Sevgililer 28 gün), *Son sipariş* (etkinliğin bitişi − 10 gün ABD kargo tamponu; ay boyu etkinliklerde ay sonuna göre), *Bitiş*.
- **Aşama:** Yaklaşıyor → **Tasarla ve listele** → **Satış zirvesi** → Son çağrı → Bitti; ilerleme çubuğu hazırlık başlangıcından son siparişe.
- **Şimdi listele:** tasarım ve satış aşamasındaki dönemler, en acil üstte (yayın tarihine/son siparişe kalan gün), ilk 6 niş bağlantısıyla.
- **12 aylık görünüm:** ay ay etkinlikler, aşama renkleriyle; tıklayınca ayrıntı kartına gider.
- **Ayrıntı kartı:** ipucu (TR/EN/DE), ürün odağı (tişört / sweatshirt / ikisi), **Comfort Colors 1717 ve Gildan 5000 renk önerileri** (marka kataloğundaki adlarla, renk noktalarıyla; test adların katalogda olduğunu denetler), gruplanmış **niş arama ifadeleri** (Aile, Öğretmen, Hemşire, Komik, Retro, Kişiye özel, Eşleşen/grup, Evcil hayvan…). İfadeler Etsy ABD alıcısının yazdığı İngilizce terimlerdir; yıl geçenler (`class of {year}`) etkinlik yılıyla dolar. Tıklayınca **Niş bulucu** o ifadeyi analiz eder; her ifadenin yanındaki **+** onu sezonuyla **Fikirlere ekler** (Şimdi listele kutusunda da); Fikirlerdekilerde + yerine durum noktası görünür. Fikir sayıları (fikir / tasarımda / listelendi), bağlı bölümler, SKU ve ilan sayıları da kartta.
- **Her zaman satan nişler:** meslek, aile, hobi, evcil hayvan, inanç, komik, parti, estetik, farkındalık ve kişiye özel tarihsiz nişler.
- **Bölüm ↔ sezon eşleşmesi:** Ayarlar tablosunda (`section_seasons`, JSON); bölüm adından/kodundan otomatik öneri (yeni dönemler için de: Nurse → Hemşireler Haftası, Autism → Otizm, Football → Game Day, Fall → Sonbahar…).
- **Yapılacaklar:** hazırlık penceresindeki ve bağlı bölümlerinde 10'dan az uygulama ilanı olan sezon; ayrıca tasarım/satış aşamasındaki bir sezona bağlı ama hâlâ "Fikir" durumundaki takip edilen nişler.
- Veri: `src/lib/niche/seasons-data.ts`, görünüm modeli `src/lib/niche/calendar-view.ts` (saf, testli).

## Katalog: Niş bulucu (`/nisler`)

Bir arama ifadesinin Etsy'deki durumunu ölçer. **Etsy'nin herkese açık aramasını yalnızca okur** (`GET /v3/application/listings/active`, yalnızca API anahtarı; mağaza jetonu gerekmez); mağazaya hiçbir şey yazılmaz, yazma kilidi değişmedi.

- **Arama:** İngilizce ifade; "Sonuna shirt ekle" (giyim sözcüğü yoksa), isteğe bağlı fiyat aralığı. Her analiz en fazla **3 GET** (alaka sırasıyla 2 × 100 ilan + en yeni 100 ilan); aynı arama **6 saat** önbellekte (`NicheSearch` tablosu), "Yeniden ara" önbelleği atlar. Aramalar 365 gün / en fazla 2000 kayıt saklanır.
- **Ölçümler:** toplam ilan (rekabet), ilk 48 ilanın (ilk 2 sayfa) favori medyanı/ortalaması/üst çeyreği (talep; Etsy satış adedi vermez), fiyat bandı (çeyrekler, medyan, en düşük/yüksek; USD), yeni ilan hızı (en yeni 100 ilandan günde ~kaç), ön sayfa ilan yaşı ve son 180 günde açılanların payı, ön sayfadaki mağaza sayısı ve en kalabalık mağazanın payı, kişiselleştirme oranı, giyim oranı (görüntülenme Etsy'den gelirse görüntülenme/gün).
- **Fırsat puanı (0-100):** %45 talep + %35 (100 − rekabet) + %20 tazelik; tek mağaza ön sayfanın ≥%25'ini tutuyorsa −8; 50'den az ilanda en fazla 55. Yüksek (≥60) / Orta (≥40) / Zor. **Neden?** listesi her etkeni açıklar (rekabet, talep, tazelik, yeni kazananlar, tekel, hızla dolan niş, giyim dışı sonuçlar, kişiselleştirme, fiyat bandı). Puan sezgiseldir; karar öncesi ilanlara bakılmalı.
- **Etiketler:** rakiplerin en çok kullandığı 40 etiket ve kullanım oranı; uzun (3+ sözcük) etiketler "uzun kuyruk" diye işaretlenir; tıklayınca o etiketle arar; **İlk 13 etiketi kopyala** (Etsy'nin 20 karakter sınırını aşanlar atlanır). Başlıklarda sık geçen iki sözcüklü ifadeler.
- **Ön sıradaki ilanlar:** ilk 24 ilan (başlık Etsy'de açılır, fiyat, favori, yaş).
- **Senin ilanların:** başlığı/etiketi ifadenin tüm anlamlı sözcüklerini içeren kendi ilanların (uygulama + içe aktarılan).
- **Önceki aramaya göre:** aynı ifade en az 20 saat önce arandıysa ilan sayısı ve puan farkı.
- **Fikirler** (eski adı Takip listesi; `NicheIdea`): Niş bulucuda **Fikirlere ekle**, takvimde **+**, Prompt üreticide **Fikir ekle** ile tek listeye düşer. Zaten olan bir fikir yeniden eklenince durumu/notu değişmez, boş sezonu doldurulur. Sezon (ifadeden otomatik öneri), durum (Fikir / Tasarlanıyor / Listelendi / Vazgeçildi), öncelik, notlar; listede son puan, rekabet, kendi ilan sayısı; durum/sezon süzgeci; satırda düzenleme, arama, Fikirlerden çıkarma. Değişiklikler Günlük'e yazılır.
- **Son aramalar:** ifade başına son kayıt, kaç kez arandığı ve ilk aramadan bugüne rekabet değişimi.
- Kod: `src/lib/niche/` (`keyword`, `analyze`, `deadlines`, `calendar-view` saf ve testli; `service.ts` sunucu), arayüz `src/components/niche/`. i18n: `niche-parts` (TR/EN/DE).

## Katalog (`/katalog`)

Katalog tamamen **senin eklediğin** verilerden oluşur. Eski `/katalog/markalar` adresi buraya yönlenir. **Her şey yereldir; Etsy'ye hiçbir çağrı yapılmaz.**

Gezinme **kartlarla** yapılır (soldaki tür listesi ve marka sekmeleri kaldırıldı); üstteki yol satırı (*Katalog › Giyim › Comfort Colors › 1717*) ile girip çıkarsın.

- **Ana ekran** (`/katalog`): ana tür kartları (marka ve model sayısı, marka adları) ve **+ Ana tür ekle** kartı.
- **Renkler** (ayrı sayfa `/renkler`, menüde Ürün ayarları › Renkler; eski `/katalog/renkler` yönlenir): **tüm sistemin tek ortak renk listesi.** Renkler **kart** olarak görünür (büyük renk alanı: tıklayınca renk seçici; ada tıklayınca yeniden adlandırma; ton, mockup sayısı, sıra, silme); **Kart / Tablo** düğmesiyle tablo görünümüne geçilir (tercih tarayıcıda hatırlanır); arama. Renk yalnızca burada oluşturulur, yeniden adlandırılır, renk kodu ve açık/koyu tonu değiştirilir, sıralanır ve silinir; profilden toplu renk alma da burada. Ad benzersizdir ve en fazla 20 karakterdir (Etsy varyasyon adıyla aynı). Yeniden adlandırma her yerde geçerli olur (mockup dosya adları yenilenir, profil eşleşmesi korunur). Mockup'ı olan renk silinemez; silinen renk modellerden de çıkar. Liste en fazla 300 renk.
- **Ana tür** (`?cat=<id>`): marka kartları (model sayısı ve model kodları), **+ Marka ekle** kartı; ana türü yeniden adlandır / sil.
- **Marka** (`?brand=<id>`): model kartları (kod, ad, tür · kime · beden aralığı, renk noktaları; rengi olmayan model uyarılı), arama, **Model ekle** kartı; markayı yeniden adlandır / sil.
- **Model ekle / düzenle** penceresi: kod, ad (zorunlu), tür, kime; **Etsy kategorisi** (boşsa ana türün varsayılanı; liste Etsy'den yalnızca okunur, istenince yüklenir); **bedenler kart olarak** (Enter/virgül, sıralama okları, sil; hazır setler: Yetişkin XS–5XL, Genç, Çocuk 2T–5T, Bebek); beden girilince **ölçü tablosu** (genişlik, boy, kol; inç/cm geçişi, inç saklanır) ve **beden başına maliyet** (ilk maliyeti boşlara uygula); **renkler ortak listeden checkbox'lı kartlarla** (A–Z, önce koyular, önce açıklar, liste sırası; arama; tümü/koyular/açıklar/temizle); kumaş, kalıp, özellikler, bakım, notlar.
- **Model sayfasında ayrıca:** Etsy kategorisi (değiştir / ana türün varsayılanına dön), renk seçiminde sıralama, **beden başına maliyet** kartı ve **beden × renk kombinasyonları** tablosu (hücre, beden sütunu ya da renk satırı tıklanır, anında kaydedilir; kapalı olanlar profilde/ilanda kapatılacak).
- **Ana tür sayfası:** varsayılan Etsy kategorisi.
- **Sabit görseller** (model sayfası, kartlar): size chart, color chart, bakım vb. En fazla 10 görsel. Görsele ad verilir; dosya adı bundan oluşur (ör. comfort-colors-1717-size-chart.png). Ad değiştirme (Drive'da da), sıralama, **İlana ekle** açma/kapama, silme (Drive'da çöpe). Dosyalar tarayıcıdan doğrudan Drive'a, **Katalog görselleri / <marka model>** klasörüne yüklenir (Ayarlar → Drive özellik klasörleri'nden değiştirilebilir). **Taslak gönderiminde ve profil eşitlemede** profilin modelinin görselleri, profil sabit fotoğraflarından sonra eklenir; Etsy'nin 20 görsel sınırı aşılırsa uyarılır.
- **Chart oluştur** (tarayıcıda, ücretsiz, PNG; genişlik 2000 px): Beden tablosu (inç / cm / ikisi, kol), Renk tablosu (sıralama seçenekli), Bakım (ikonlu; madde seçimi), Sipariş adımları, Ürün detayları (kumaş, kalıp, özellikler). Başlık, alt başlık, tema (açık/koyu/sıcak), vurgu rengi, alt not ayarlanır; canlı önizleme; **Modele ekle** sabit görsel olarak kaydeder (Drive gerekir).
- **Açıklama kodları:** `{models}` (marka, kod, ad, kumaş, kalıp) ve `{availability}` (olmayan beden-renk kombinasyonları, ör. "Pepper: not available in 3XL"; yalnızca sunulan bedenler) eklendi; `{size_chart}`, `{colors}`, `{fabric}`, `{brand}`, `{care}` duruyor.
- **Profil oluştur** (`/katalog/profil-olustur`, Katalog ana ekranındaki düğme ya da model sayfasındaki "Başka modellerle birlikte" bağlantısı): modeller kartlardan seçilir, **ana model** (taç) seçilir, çok modelde her modele **Style adı** verilir (varsayılan: modelin türü). Canlı kontrol: birleşik bedenler, renk sayısı, açık/toplam kombinasyon ve Etsy sınırı (2 varyasyonda 400, 3 varyasyonda 2500), model başına olmayan bedenler/renkler ve kapalı kombinasyonlar, ilana eklenecek model görseli sayısı, uyarılar (renksiz model, maliyetsiz model). Profil **pasif ve yerel** oluşur: 1 model → Size × Color, 2+ model → Style × Size × Color; renkler birleşim (A–Z), olmayanlar ve model tablosundaki kapalılar kapalı; maliyet = modelin beden maliyeti + genel maliyetler (tek modelde beden değerine, çok modelde kombinasyona). Etsy kategorisi ve `{brand}` `{fabric}` `{care}` ana modelden; açıklama şablonu `{models}` `{size_chart}` `{colors}` `{availability}` içerir. Tek modelden "Bu modelden profil oluştur" da aynı kurala geçti.
- **Profil sayfasında "Katalog modelleri"**: bağlı modeller (ana model taçlı) ve **Modellerden güncelle**: önce değişiklik önizlemesi (eklenecek/çıkacak beden-renk-style, kapanacak/açılacak kombinasyon, maliyetler), onaylayınca uygular; **fiyatlar ve fiyat kipi korunur**. Etsy'ye gönderim ayrıdır.
- **Çok modelli profilde kodlar:** `{size_chart}` her model için başlıklı tablo, `{models}` "Style: model" satırları, `{availability}` model etiketiyle; model görselleri tüm modellerden (ana model önce).
- **Chart stili** (Chart oluştur → Stil; tüm chart'lar ve modeller için ortak, tarayıcıda saklanır): **Yazı** (başlık/metin Google fontu, boyut, kalın), **Renk** (7 hazır palet; arka plan, yazı, başlık satırı, satır, çizgi, vurgu ayrı ayrı; arka plan görseli ve üstüne renk örtüsü; köşe yuvarlaklığı; çerçeve), **Marka** (logo, mağaza adı, alttaki slogan, logo/ad üstte ya da altta, mağaza adı filigranı), **Düzen** (oran 1:1 2000×2000, 4:5 2000×2500, 3:4 2000×2667; renk kutucuğu kare/daire/tişört; sütun sayısı). Beden tablosunda isteğe bağlı **tişört çizimi üzerinde genişlik/boy/kol okları**. Chart'lar Drive'da **Katalog görselleri / <marka model>** klasörüne yüklenir.
- **Boş mockup uyarıları:** model sayfası, marka kartları (⚠ rozet) ve Profil oluştur ekranı; modele uyan boş mockup sayısı (renk + tişört türü), **baskı kutusu olmayan** mockuplar ve mockupu olmayan renkler. Model sayfasındaki "Profil oluştur" düğmesi başlıkta; Profil oluştur ekranına modeli seçili açar.
- **Profile otomatik bağlama:** profil oluşturulunca ve **Modellerden güncelle**'de uyan boş mockuplar (renk + tişört türü; çok modelde Style değerleri de) profile otomatik bağlanır. Model görselleri (chart'lar dahil) profilde **Mockup ve medya → Sabit fotoğraflar** altında, profil fotoğraflarından sonra **bağlı** görünür; her profilde görsel başına **İlana ekle** açılıp kapatılabilir (`ListingProfile.modelMediaOff`). Eski profiller için bir kez "Modellerden güncelle" çalıştırılmalı.
- **Ayarlar → Etsy Ücretleri → Genel ürün maliyetleri:** baskı, ambalaj, kargo etiketi, diğer (kalem başına USD; kâr hesabında kullanılacak).
- **Model sayfası** (`?style=<id>`): bilgiler, **Düzenle**, **Modeli sil**; **renkler ortak listeden seçilir**: tüm renkler kutucuk olarak görünür, tıklayınca modele eklenir ya da çıkar (anında kaydedilir); *Tümü / Modelde olanlar / Olmayanlar* ve *açık / koyu* süzgeci, arama, *Görünenleri ekle / çıkar*; aynı ana türdeki başka modelin renklerini kopyalama. Modelde yeni renk oluşturulamaz. **Bu modelden profil oluştur** modelin bedenleri ve renkleriyle pasif profil açar. **Mockup durumu** boş mockup'ı olmayan renkleri listeler. Ölçü tablosu girildiyse beden ölçüleri.
- **Mockup şablonları:** renk sekmesi ve "yeni renk" kaldırıldı; mockup yüklerken renk ortak listeden seçilir (sayfada Renkler bağlantısı).
- **Veri:** `CatalogCategory` → `CatalogBrand` → `CatalogModel`; renkler `MockupColor` (ortak liste) ve model bağlantısı `CatalogModelColor` (modelId, colorId). Migration `20261214000000_user_catalog`, `20261218000000_shared_colors`, `20261219000000_model_details` (`CatalogCategory.taxonomyId`, `CatalogModel.taxonomyId`, `costs`, `unavailable`), `20261220000000_model_media` (`ModelMedia`), `20261221000000_profile_models` (`ListingProfile.catalogModels`) (eski model başına `CatalogColor` tablosu kaldırıldı).
- **Profil ↔ katalog:** profil düzenleyicisinde **Boş ürün modeli** katalogdaki modellerden seçilir (`ana tür · marka kod – ad`); `{size_chart}` (ölçü tablosu girildiyse) `{fabric}` `{brand}` `{care}` kodları çözülür. Sunucu şablon çözümünden önce modelleri yükler (`loadCatalogRegistry`). Silinen bir model, ona bağlı profillerden otomatik kaldırılır; kayıtta bilinmeyen model kimliği temizlenir.

## Mockup şablonları (`/bos-mockuplar`) ve mockup üretimi (yalnızca Liste üret'te)

- **Mockup şablonları** (eski adı Boş mockuplar; Drive klasörünün adı değişmedi): global kütüphane. 2026-11-29'da tüm renkleri silindi (mockup'ı olan renk olsaydı kalırdı); renkleri yeniden sen eklersin. **Renk eklerken** addan renk otomatik bulunur ve yanında gösterilir, ton önerilir; renk seçiciyle elle değiştirilebilir (`MockupColor.hex`). Her mockup bir kütüphane rengine bağlıdır (Renk - Tişört türü - Cinsiyet - Tasarım yeri - Görünüm - Açıklama) ve ön/arka/cep/omuz/kol/yaka için birden çok baskı kutusu taşıyabilir. Seçenek listeleri **Ayarlar → Mockup şablonu seçenekleri** kartından yönetilir. Drive'dan toplu içe aktarma vardır.
- **Mockup üretimi** artık yalnızca Liste üret'in 2. adımında (eski `/mockup` adresi oraya yönlenir). Mevcut SKU'lar için SKU × profil çiftlerinden taslak ilan ve görsel üretir (sihirbazın 2. adımıyla aynı bileşen). Mürekkep tonuyla uyumsuz renkler atlanır, zaten var olan çiftler tekrar oluşturulmaz.
  - **Filtreler:** çizilen görseller Tişört türü, Cinsiyet, Görünüm ve Tasarım yeri çoklu seçimleriyle süzülür; "Tümünü seç / temizle" yalnızca görünenlere uygulanır.
  - **Mockup'lar tarayıcıda çizilir:** tasarım baskı kutusuna döndürme, perspektif, gölge ve kırışıklıkla yerleştirilir. **Önce hepsini çiz**, sonra her ilana girecek görselleri seç; **Hepsini sırayla Drive'a yükle** görselleri `SKU klasörü / <profil adı>` altına yükleyip taslaklara bağlar (yarıda kalırsa devam eder).
  - **Etsy varyasyon görselleri:** renk varyasyonlu ilan Etsy'ye gönderilirken her rengin ilk mockup görseli o rengin varyasyon görseli yapılır; hata verirse gönderim başarısız sayılmaz, uyarı yazılır.
- **Mockup yerleşimleri:** Ön Yüz, Arka Yüz, Sağ/Sol Kol İçi, Sağ/Sol Kol Dışı, Yaka. Her yerleşim kendi tasarım dosyasını basar (`_back`/`_arka`, `_sagkolic`, `_solkolic`, `_sagkol`/`_kol`, `_solkol`, `_yaka`). **Full Size / Mini Size** (Mini'de tasarım kutunun %15–80'i), 6 hizalama düğmesi, **kutuları diğer mockup'lara uygula**.

## Katalog: Boşluk kırp (`/katalog/kirp`)

Tasarımın etrafındaki boş alanı **sıfır boşlukla** keser. Pikseller, renkler ve çözünürlük değişmez; arka plan silinmez, leke temizliği yapılmaz. Eski `/katalog/vektor` ve `/katalog/arka-plan` adresleri buraya yönlenir. Her şey tarayıcıda çalışır; görsel hiçbir yere gönderilmez.

- **Boşluk türü:** Otomatik (kenar piksellerinin yarısı ya da fazlası şeffafsa "şeffaf", değilse "düz renk"; algılanan kenar rengi gösterilir), Şeffaf boşluk, Düz renk boşluk.
- **Şeffaf:** alfası **saydamlık eşiğinin** (varsayılan 8) üstündeki piksellerin sınır kutusuna kesilir; eşiğin altındaki neredeyse görünmez gürültü kırpmayı genişletmez.
- **Düz renk (ör. beyaz JPG):** kenarın baskın rengine **renk toleransından** (Lab deltaE, varsayılan 10) uzak piksellerin sınır kutusuna kesilir; zemin olduğu gibi kalır.
- Kenarlardan içeri taradığı için büyük görsellerde de hızlıdır. İçerik bulunamazsa görsel kırpılmadan bırakılır.
- **Kuyruk:** birden çok görsel, aynı ayarlarla **Hepsini kırp**, **Hepsini ZIP indir**. Önizlemede kırpma çerçevesi (mavi) ve sonuç; kesilen kenarlar piksel olarak yazılır.
- **Çıktı:** `<ad>_kirp.png`, özgün çözünürlük, **300 ppi** (`pHYs`).
- **SKU klasörüne kaydet:** kaynak SKU tasarımıysa PNG, SKU klasörü içindeki **`Kirpilmis`** alt klasörüne yüklenir (tarayıcıdan doğrudan Drive'a). Özgün dosya değiştirilmez/silinmez. Günlüğe `upload.trim` yazılır.
- Kod: `src/lib/imgtrim/` (`trim` saf ve testli, `png-phys`, `filenames`, `browser`), arayüz `src/components/imgtrim/trim-tool.tsx`. i18n: `trim-parts` (TR/EN/DE).

## Tasarım yükleme (`/tasarim-yukle`)

Eski Mockup üret sayfasının yerini aldı. Baskı dosyaları SKU'lara gruplanıp doğrudan Drive'a yüklenir (Liste üret'in "Sıfırdan tasarım at" ekranıyla aynı). Bitince "Devam" Liste üret'in mockup adımını açar.

## Niş ve tasarım stüdyosu (`/studyo/...`)

Gemini API ile nişten tasarıma: **Niş bulucu → Prompt üretici → Tasarım üret → Tasarım temizle → bölüme SKU → Liste üret**. Anahtar: Vercel ortam değişkeni `GEMINI_API_KEY` (Ayarlar → Yapay zekâ; anahtar uygulamaya yazılmaz). Etsy'ye hiçbir şey gönderilmez.

- **Prompt üretici** (`/studyo/prompt`): niş/ifade, adet (1-20), stiller, kime, yazı olsun/olmasın + yazı fikirleri, notlar ve isteğe bağlı **set/kişiselleştirme tanımı**. Gemini metin modeli (varsayılan `gemini-3.5-flash-lite`) Etsy'de satan, baskıya hazır, marka/telif içermeyen prompt'lar yazar (JSON). Prompt'lar düzenlenir, elle eklenir, arşivlenir, silinir; seçilenler Tasarım üret'e gider. Niş bulucu sonucunda "Bu niş için prompt üret" bağlantısı var.
- **Fikirler paneli** (Prompt üretici'nin üstünde): Fikirler listesi (arama; *Açık olanlar* / tümü / durum ve sezon süzgeci), yeni fikir ekleme (isteğe bağlı sezonla), çoklu seçim, fikir başına adet ve **Seçilenlerden prompt üret** (formun stil, kitle, yazı, not ve set ayarlarıyla; bir seferde en fazla 12 fikir, her biri ayrı Gemini çağrısı). Fikrin adına tıklamak onu forma yazar; rozetler o fikirden üretilen prompt sayısıdır. Prompt üretilen fikir *Fikir* durumundaysa **Tasarlanıyor** olur. Niş bulucu → Fikirler sekmesinde de aynı toplu üretim var.
- **Tasarım üret** (`/studyo/uret`): prompt seç, görsel modeli (varsayılan **Nano Banana 2.1** `gemini-nano-banana-2.1`), boyut (1K/2K/4K), oran, varyantlar:
  - **Koyu mürekkep** (açık tişört; beyaz zeminde), **Açık mürekkep** (koyu tişört; siyah zeminde), **Nötr** (her ikisi; macenta zeminde).
  - İlk varyant prompt'tan, sonrakiler **aynı tasarımın yeniden renklendirilmesiyle** (görsel düzenleme) üretilir; tasarım tutarlı kalır.
  - Tahmini maliyet ve son 30 gün harcaması gösterilir. Görseller tek tek üretilir (`maxDuration` 300 sn) ve Drive'da **Tasarım Stüdyosu** klasörüne kaydedilir (`StudioImage`); klasör Ayarlar → Google Drive → Özellik klasörleri'nden değiştirilebilir.
- **Tasarım temizle** (`/studyo/temizle`): tarayıcıda, ücretsiz:
  - **Zemin kaldırma:** varyantın zemin rengi (beyaz/siyah/macenta) renk anahtarıyla şeffaflaştırılır; yumuşak kenarda zemin rengi pikselden ayrılır (hale kalmaz); "Yalnızca dış zemin" tasarım içindeki aynı rengi korur.
  - **Leke silme:** belirtilen pikselden küçük opak adacıklar silinir.
  - **Boşluk kırpma:** Boşluk kırp ile aynı yöntem; 300 ppi PNG.
  - **Önizle** (açık ve koyu zeminde), **ZIP indir**, **bölüme aktar**: her prompt bir SKU, her varyant o SKU'nun bir tasarımı (mürekkep tonu varyanttan); dosyalar tarayıcıdan doğrudan Drive'daki SKU klasörüne yüklenir. Sonra Liste üret'te mockup ve ilan.
  - **Harici arka plan API'si** (isteğe bağlı): `REMOVE_BG_API_KEY` ya da `PHOTOROOM_API_KEY` tanımlıysa seçilen görseller o servisle şeffaflaştırılır (yeni görsel kaydı).
- **Set ve kişiselleştirme** (`/studyo/setler`): çoklu (ön + arka + kol + cep + ense parçaları ve notları) ve kişiselleştirilebilir (alan adı, örnek değer, en fazla karakter, zorunlu) tasarım tanımları (`DesignSpec`). Prompt üretici parçalar için ayrı prompt yazar, kişiselleştirmede yazı alanı bırakıp örnek değeri yer tutucu yapar. **Alıcı talimatı** alanlardan otomatik oluşur (≤ 1024 karakter), kopyalanıp profilin kişiselleştirme sorusuna yapıştırılır.
  - **Kişiselleştirmeli tasarımlarda yapay zekâ yalnızca resmi çizer:** prompt yönergesi her alan (NAME, YEAR, CUSTOM TEXT, DATE, INITIALS, NUMBER; hızlı alan düğmeleri; etiketten otomatik) için tasarımda **tamamen boş** bir alan bırakmasını, hiçbir isim, yıl ya da yer tutucu kelime çizmemesini ister; yazılar düzenleyicide katman olarak eklenir. Varyant düzenlemesi boş alanları korur.
  - **Örnek değer setleri** (en fazla 10; "Otomatik doldur") düzenleyicide liste/mockup örnekleri için kullanılır; ek yapay zekâ maliyeti yoktur.
- **Kişiselleştirme şablonları** (`/studyo/sablonlar`): ücretsiz, uygulama içi Canva benzeri düzenleyici (Fabric.js arayüz; çizim ve dışa aktarma kendi 2D canvas kodumuzla, önizleme = baskı dosyası).
  - Görseli olan bir prompt'tan şablon oluşturulur (★ kişiselleştirmeli): varyant görselleri, set tanımının alanları ve örnek değerleri gelir. Gemini tanımlıysa **yapay zekâ yazı yerleşimi önerir** (görsele bakar; konum, boyut, font, renk, kavis), sonra elle düzeltilir. Tasarım üret'te kişiselleştirmeli prompt'ta "Düzenleyicide aç" bağlantısı var.
  - Tuval **4500×5400 px, 300 ppi**. Katmanlar: görsel (genişlik, açı, opaklık, zemin kaldırma + tolerans) ve yazı (`{NAME}` gibi alan kodları ya da sabit yazı; font, kalın/italik/BÜYÜK, hizalama, boyut, açı, harf/satır aralığı, **kavis**, varyant başına renk, kontur, gölge, ortalama, öne/arkaya, silme). Sürükle, döndür, boyutlandır; Ctrl+S kaydeder.
  - **Fontlar:** 25 Google Fonts + kendi yüklediğin fontlar (ttf/otf/woff/woff2, ≤ 3 MB; Drive Tasarım Stüdyosu klasörü, `CustomFont`).
  - **Çıktılar** (seçili varyantlar; görselsiz şablonda hepsi): **Örnekler** (her örnek set × varyant PNG/ZIP; bölüme SKU olarak aktar → Liste üret'te mockup), **Sipariş** (alanları gir, önizle, baskı dosyası indir), **Toplu** (her satır bir sipariş; virgül, sekme, `;` ya da `|`; ZIP), **Etsy talimatı** (kopyala; profilin kişiselleştirme sorusuna), **Kopyala** (yerleşimi başka bir prompt'un görselleriyle yeni şablona). Uzun değerler uyarılır.
- **Ayarlar → Yapay zekâ:** anahtar durumu ve kurulum adımları, metin/görsel modeli (listeden ya da elle model kimliği), varsayılan boyut ve oran, harici arka plan API'leri.
- Veri: `DesignSpec`, `DesignPrompt`, `StudioImage` (migration `20261215000000_design_studio`), `DesignTemplate`, `CustomFont` (`20261217000000_design_templates`). Kod: `src/lib/studio/` (`prompt-core`, `cleanup`, `pricing` saf ve testli; `gemini`, `service`, `bg-providers` sunucu), arayüz `src/components/studio/`.

## Satışlar (`/satislar`)

29 Kasım'da kaldırılan Satışlar paneli kullanıcı isteğiyle **sade** olarak yeniden kuruldu (menü: Liste › Satışlar). **Etsy'den yalnızca okunur; mağazaya hiçbir şey yazılmaz; alıcı adı/adresi/e-postası saklanmaz.**

- **Etsy'den güncelle**: siparişler (`GET /shops/{shop}/receipts`) okunup saklanır (`SaleOrder`, `SaleItem`: tarih, durum, ara toplam, kargo, vergi, indirim, kalem başına ilan, adet, fiyat, kargo, varyasyonlar). İlk seferde son 365 gün, sonra son eşitlemeden 3 gün öncesinden. Gece işi (`/api/cron/purge-trash`) de her gece günceller. İptal/iade ve ödenmemiş siparişler rapora girmez.
- **Dönem**: 7 gün, 30 gün, bu ay, geçen ay, 90 gün, bu yıl ya da tarih aralığı; özet kartları bir önceki eşit dönemle kıyaslanır.
- **Hesap** (kalem başına): ciro = fiyat × adet − indirim payı + kargo; Etsy ücretleri = listeleme ücreti × adet + işlem oranı × ciro + ödeme oranı × (ciro + vergi payı) + sabit ödeme ücreti payı (Ayarlar → Etsy Ücretleri); maliyet = birim maliyet × adet; net kâr = ciro − ücret − maliyet − Ads.
- **Birim maliyet**: ilanın profili (eşleşen kombinasyon maliyeti > değer maliyeti > baz maliyet), yoksa profilin katalog modelinin beden maliyeti + genel maliyetler (çok modelde Style değeriyle model bulunur). Bulunamazsa "maliyetsiz" uyarısı.
- **Özet kartları**: ciro, Etsy ücretleri, ürün maliyeti, Etsy Ads, net kâr, kâr marjı, sipariş/adet (önceki döneme göre yüzde).
- **Günlük grafik**: ciro çubukları ve net kâr çizgisi.
- **Tablolar**: İlanlar (adet, ciro, ücret, maliyet, Ads, net kâr, marj, ROAS; sıralanabilir; zarar edenler kırmızı; Etsy bağlantısı) ve Model (Style) / Beden / Renk kırılımları.
- **Etsy Ads**: Etsy API ilan bazında Ads harcaması vermediği için Etsy Ads panelindeki ilan tablosu (başlık satırıyla, sekme/virgül/noktalı virgül ayrımlı; EN/TR kolon adları) bir dönem için yapıştırılır → önizleme (ilan kimliği ya da başlıkla eşleme) → kaydet (`AdsSpend`). Harcama ve Ads geliri rapor dönemine gün oranıyla dağıtılır; aynı dönem yeniden eklenirse eskisinin yerine geçer; dönem silinebilir. Gerçek Ads paneli kopyasının biçimi henüz doğrulanmadı.
- Veri: migration `20261222000000_sales` (`SaleOrder`, `SaleItem`, `AdsSpend`). Kod: `src/lib/sales/` (`profit`, `ads-parse` saf ve testli; `service` sunucu).

## Sistem

### Senkronlar (üst çubuk paneli ve Ayarlar → Senkronlar)

Üst çubukta bildirim zilinin yanında **Senkronlar** düğmesi: bildirim paneli gibi açılır; her senkron basit adla (İlanlar, Satışlar, Bölümler, Kargo ve iade, Drive klasörleri, Mockup şablonları, Profil fotoğrafları, Tasarım dosyaları, Üretilen mockuplar), durum (Tamam / Dikkat / Hata / Hiç çalışmadı), son çalışma zamanı ve **Çalıştır / Kontrol et** düğmesiyle listelenir; düğmede sorun varsa sarı, hata varsa kırmızı nokta. Aynı liste açıklamalarıyla **Ayarlar → Senkronlar** sekmesindedir. Sayfalardaki senkron düğmeleri (İlanlar menüsü, Satışlar, Bölümler, bölüm sayfası, SKU, profil fotoğrafları, Mockup şablonları) kaldırıldı. Eski `/sistem/saglik` adresi Ayarlar → Senkronlar'a yönlenir.

#### Önceki ayrıntılar

Tüm senkronlar tek yerde. Her kontrol önce **ne değişecek** listesini gösterir; yalnızca onayladıkların uygulanır. Uygulamadan önce durum yeniden kontrol edilir. **Hepsini kontrol et** hepsini bir arada çalıştırır; her tür için son çalışma zamanı ve bekleyen sayısı görünür.

| Senkron | Ne yapar |
| --- | --- |
| Bölümler ↔ Etsy | Yerel bölümleri Etsy bölümleriyle eşleştirir |
| Etsy kargo / iade / hazırlık | Seçili Etsy kimliklerinin hâlâ var olduğunu kontrol eder |
| Drive klasörleri | Bölüm, profil ve SKU klasörlerini doğrular; eksikleri oluşturur, adları düzeltir |
| Mockup şablonları | Kütüphanenin şablon dosyalarını Drive'la karşılaştırır; adları kurala göre düzenler |
| Sabit fotoğraf / video | Profil medyasını Drive'la karşılaştırır |
| Tasarım dosyaları | SKU dosyalarını Drive'la karşılaştırır |
| Üretilen mockuplar | İlanlara bağlı mockup görsellerini Drive'la karşılaştırır |

- **Gece kontrolleri:** her gece (Vercel Cron, `CRON_SECRET` gerekir) Etsy ve Drive **yalnızca okunarak** kontrol edilir; hiçbir şey uygulanmaz. Bekleyen sorunlar Yapılacaklar'da görünür. Aynı gece işinde süresi dolan Silinenler ve 90 günden eski günlük kayıtları temizlenir.
- **Tüm listeleri senkron et** (Etsy ilanları) İlanlar sayfasındaki "…" menüsündedir.
- Uygulama yalnızca `drive.file` iznini kullanır, yani Drive'a **elle** koyduğun dosyaları kendiliğinden göremez. Bunlar **Drive'dan ekle** (Google Picker) düğmeleriyle uygulamaya alınır.

### Silinenler (`/silinenler`)

- Silinen her şey 30 gün burada durur ve tek tıkla geri yüklenir. Süresi dolanlar her gece kalıcı olarak silinir.
- Ne silinebilir: **tasarım** (kalanlar yeniden numaralanır), **SKU** (ilanlarıyla birlikte), **bölüm** (içindekilerle birlikte), ilanlar, üretilmiş mockup'lar, profiller ve medya. Toplu silme bölüm sayfasında, ilanlarda, profillerde, medyada ve üretilen mockup'larda vardır.
- **Onay:** bölüm silerken adını, 10'dan fazla öğe silerken `SIL` yazman gerekir.
- **Etsy taslakları:** istersen Etsy'deki taslaklar da silinir (yalnızca hâlâ taslak olanlar). **Drive dosyaları** Drive çöp kutusuna taşınır.

### Günlük (`/gunluk`)

Silme, Etsy gönderimi, senkron, toplu değişiklik, yükleme, kopyalama, yedek ve ayar olaylarını **90 gün** tutar; kategoriye ve metne göre süzülür. Kayıt metinleri olay anındaki dilde saklanır.

### Ayarlar (`/settings`)

- **Etsy bağlantısı:** OAuth ile bağlanma, bağlantı testi.
- **Varsayılan listeleme ayarları:** kategori, kargo profili, iade politikası, hazırlık süresi vb.
- **Etsy ücretleri:** listeleme, işlem, ödeme işleme ve Offsite Ads oranları.
- **Google Drive:** bağlanma, test, kesme, **ana klasörü seç** (Google Picker; istenirse mevcut klasörler taşınır).
- **Boş mockup seçenekleri:** tür, cinsiyet, tasarım yeri ve görünüm listeleri.
- **Senkronlar:** tüm senkronların durumu ve çalıştırma (bkz. Senkronlar).

---

## Diğer özellikler

### Yayına hazırlık

- İlan sayfasında bir kontrol listesi, listelerde "Hazır / N sorun" rozeti ve "Sorunlular / Uyarılı" filtresi var.
- **Kritik sorunlar gönderimi engeller:** görsel yok; başlık, açıklama ya da fiyat eksik; kategori, kargo profili ya da iade politikası eksik; hatalı etiket.
- **Uyarılar gönderimi engellemez:** 13'ten az etiket, 5'ten az görsel, kısa başlık, profile bağlı olmama vb.

### Kopyalama ve etiket kütüphanesi

- **Profili kopyala:** boş mockup bağlantıları her zaman kopyalanır (dosya kopyalanmaz, kütüphane ortaktır); istersen sabit medya Drive dosyalarıyla birlikte kopyalanır.
- **İlanı kopyala:** başka bir tasarım (SKU) ve profile kopyalanır, yeni bir yerel taslak olur.
- **Etiket kütüphanesi:** her bölümün ve profilin kendi etiket seti var. Yeni taslaklarda birleştirilir ve 13 etikete kırpılır. Mevcut ilanlara "Kütüphaneden etiket ekle" ya da Toplu Değişiklik ile eklenir.

### Yedek

- **İndirme:** `/admin` → **Yedeği indir (JSON)** tüm veriyi indirir; schema'daki **her tablo** (çeviri ve senkron kayıtları dahil; eski satış/stok tabloları da) otomatik olarak dahildir ve bir test bunu denetler. Dosya şifresizdir, kimseyle paylaşma.
- **Haftalık otomatik yedek:** her pazartesi 07:00'de (Türkiye saati) Drive'daki "Yedekler" klasörüne şifreli yedek atılır; son 8 tutulur. Şifre `SESSION_SECRET`'tan türetilir; açmak için `scripts/decrypt-backup.mjs`.

### Admin paneli (`/admin`)

Sitede bağlantısı yoktur; adres çubuğuna `/admin` yazınca açılır, arama motorlarına kapalıdır. Ayrı şifreyle girilir (`ADMIN_PASSWORD`, en az 12 karakter), oturum 8 saat sürer. Tüm tablolar listelenir; satır düzenlenebilir ya da silinebilir. Gizli alanlar maskelidir. Arayüzü yalnızca Türkçedir.

## Bilinen eksikler

- Boş mockup yüklendikten sonra "Otomatik bul" kendiliğinden açılmıyor; düğmeye basman gerekiyor.
- Çok tasarımlı ilanlarda "Design" açılır listesinin Etsy'de kabul edilip edilmediği henüz doğrulanmadı (reddedilirse metin sorusuna geçilir).
- Geri yüklenen tasarım SKU'nun sonuna eklenir, eski sırasına dönmez.
- Bazı sunucu/senkron plan metinleri (ör. senkron plan ayrıntıları, Etsy'den gelen hata ayrıntıları) henüz yalnızca Türkçedir.
- Yapay zekâ ile başlık ve etiket üretimi yoktur; sonraki aşamada.

### 2026-11-30 güncellemeleri
- **Mockup şablonları seçenekleri katalog modellerinden:** Ürün (model, çoklu), Cinsiyet (modelin Kime'si), Tasarım yeri (modelin Baskı yerleri), Görünüm (modelin Mockup görünümleri). Ayarlar'daki liste sistemi kaldırıldı. Modele bağlı mockup yalnızca o modele uyar (katalog durum tablosu, profile bağlama, mockup üretimi).
- **Drive seçici:** uygulama temasında kendi penceresi (Drive'ım, Benimle paylaşılanlar, Uygulama klasörü; klasör yolu, arama, küçük resimler, çoklu seçim). Tüm Drive için Drive bir kez yeniden bağlanmalı (tam Drive izni). Google penceresi "Burada yok mu? Google'dan seç" ile yedek.
- **Baskı alanı otomatik bulma:** manken fotoğraflarında renk + boyun yöntemi; kutu düz, gövdenin %55'i, yakanın altı.
- **Boş mockup durumu tablosu:** renk başına Hazır / Baskı alanı yok / Mockup yok (Hepsi sekmesiyle açılır).
- **Hız:** sözlük her sayfada gönderilmez, tek dil paketi, küçük önizlemeler (300 px, Etsy il_170x135), 7 gün önbellek.
- **Kısa metinler:** sayfa alt başlıkları tek kısa cümle; bilgilendirme paragrafları kaldırıldı; renk yoksa uyarı.
