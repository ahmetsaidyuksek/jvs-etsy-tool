# Özellikler

Bu uygulama, Etsy mağazası için tişört ve benzeri baskılı ürün ilanlarını hazırlar ve Etsy'ye **taslak** olarak gönderir. Akış kısaca şöyledir: **Yeni ürün** sihirbazı (tasarım yükle → mockup üret → metin → incele ve gönder). Sonrasında ilanları yönet.

Adım adım kullanım için bkz. [how-to-use.md](how-to-use.md). Kurulum ve ortam değişkenleri [README.md](README.md) dosyasında.

---

## Görünüm, dil ve gezinme

- **Atölye teması:** sıcak tonlu, sade bir arayüz; açık ve koyu mod (üstteki tema düğmesi, tercih hatırlanır).
- **Dil değiştirici (TR / EN / DE):** üst çubukta. Arayüz Türkçe, İngilizce ve Almanca çalışır; tercih çerezde saklanır. Almanca terimler: *Inserat* (ilan), *Abschnitt* (bölüm), *Papierkorb* (silinenler). Gizli `/admin` paneli ve veritabanına yazılmış eski günlük kayıtları Türkçe kalır.
- **Kenar çubuğu:**
  - Ana: **Ana sayfa** (Yapılacaklar), **Yeni ürün**, **İlanlar**.
  - **Katalog:** Bölümler, Sezon takvimi, Profiller, Marka kataloğu, Boş mockuplar, Mockup üret.
  - **Sistem:** Sağlık ve senkron, Silinenler, Günlük, Ayarlar.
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

## Yeni ürün sihirbazı (`/yeni-urun`)

Tasarımdan taslak ilana tek sayfalık akış. Üstte adım çubuğu: **1 Yükle → 2 Mockup → 3 Metin → 4 İncele ve gönder.** Durum adreste tutulur (`?step=`, `section`, `skus`, `listings`); sayfa yenilense ya da bağlantı paylaşılsa kaldığın yerden devam edilir. Eski `/tasarim-yukle` adresi bu sihirbaza yönlenir.

- **1 Yükle:**
  - Dosyalar (PNG/JPG/WEBP, dosya başına en fazla 100 MB, bir seferde en fazla 300 dosya) **tarayıcıdan doğrudan Drive'a** yüklenir.
  - **Klasör sürükle** ya da **Klasör seç:** dosyalar adlarındaki eklere göre tasarımlara ve rollere ayrılır (`_front/_back/_sleeve`, `ön/arka/kol` vb.). "Her alt klasör ayrı SKU" seçeneği vardır; 30'dan fazla tasarım otomatik olarak birden çok SKU'ya bölünür.
  - **Gruplamayı düzenleme:** birleştir, ayır, taşı, sırala, rol değiştir.
  - **Otomatik kontroller** (tarayıcıda): mürekkep tonu önerisi (açık / koyu / her ikisi), kalite (çözünürlük ve baskı boyutu), şeffaf kenar kırpma, kopya tespiti ("Yine de yükle" seçeneğiyle).
  - **Tişört önizlemesi:** her tasarım koyu ve açık zeminde gösterilir.
  - Başarısız dosyalar **Tekrar dene** ile yeniden yüklenir. Bitince "Devam: Mockup" yüklenen SKU'larla 2. adımı açar.
- **2 Mockup:** SKU'lar önceden seçili gelir. Profiller akıllı seçilir: o bölümde en son kullanılanlar, yoksa bölümdeki ilanlarda kullanılanlar, yoksa tek aktif profil. **Üret ve Drive'a yükle** tek düğmeyle çizer, varsayılan kurallarla (ana görsel önce) görselleri seçer, Drive'a yükler ve taslak ilanları oluşturur. **Ayrıntılı seçim** açılırsa tüm ızgara görünür ve görselleri elle seçersin. Yarıda kalırsa "Kaldığı yerden devam et" yalnızca bitmemiş çiftleri işler.
- **3 Metin:** yeni taslak ilanların tablosu: başlık, etiket sayısı, şablondan çözülmüş açıklama önizlemesi. Başlık ve etiketler satır içinde düzenlenir; **toplu başlık kalıbı** (`{sku}`, `{section}`, `{colors}` ... kodları) ve **Kütüphaneden etiket ekle** vardır. Yapay zekâ yoktur; metinler profil şablonu ve etiket kütüphanesinden gelir.
- **4 İncele ve gönder:** ilan başına yayına hazırlık özeti, **Deneme** ve **Etsy'ye taslak olarak gönder**. Kritik sorunlu ilanlar gönderilmez. Bitince İlanlar'da bu ilanlara (`/listings?ids=...`) ve "Yeni ürün daha"ya bağlantı çıkar.

## İlanlar (`/listings`)

Tek sayfa, iki görünüm: **Liste** ve **Tablo** (`?view=table`). Eski `/bulk` adresi (Toplu Düzenle sayfası) `/listings?view=table`'a yönlenir. Filtre çubuğu (arama, senkron, durum, kaynak, bölüm, profil, hazırlık, Ads, Etsy'de yok) ve seçim iki görünümde de ortaktır; seçili ilanlar için Etsy'ye gönder, toplu değişiklik, kopyala ve sil her iki görünümde kullanılabilir. Başlıkta tek ana eylem **Yeni ürün**; senkron, içe aktarma, Excel'e aktarma ve şablon "…" menüsündedir. Listede her ilan için **hazırlık** ve **SEO puanı** rozetleri görünür.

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
  - Kodlar: `{title}` `{sku}` `{design}` `{section}` `{designs}` `{colors}` `{sizes}` `{price}` `{min_price}`; boş ürün modeli seçiliyse ayrıca `{size_chart}` `{fabric}` `{brand}` `{care}` (bkz. Katalog: Marka kataloğu).
  - Açıklama sınırı 13.000 karakterdir.
- **Varyasyonlar (en fazla 3):** her varyasyonun adı ve sıralı değer listesi vardır; en fazla biri **renk** olarak işaretlenir. Renk değerleri *açık* ya da *koyu* olarak işaretlenir. Açık mürekkepli tasarımlar yalnızca koyu kıyafetlere, koyu mürekkepliler yalnızca açık kıyafetlere gider.
- **Fiyat neye göre değişsin** (Etsy'deki gibi): *Değişmez*, *<varyasyon adı>'na göre* (her varyasyon için), *Tüm kombinasyonlar*. Maliyet de aynı kipi izler.
- **Birleşik fiyat tablosu:** satırlar 1., sütunlar 2. varyasyon; 3. varyasyon varsa her değeri için sekme (+ "Tümü"). Her hücreye fiyat girilebilir, her kombinasyon açılıp kapatılabilir. Satır ve sütun başlıkları altındaki tüm hücrelere toplu fiyat yazar. Öncelik: kombinasyon > 1. varyasyon değeri > 2. > 3. > baz fiyat. Kip değişince kullanılmayan fiyatlar silinmez, saklanır.
- **Maliyet ve kâr:** Etsy ücretleri düşülmüş net kâr ve marj. Ücret oranları Ayarlar'dan değiştirilir.
- **Etsy ayarları:** kategori ve kategori özellikleri, kargo profili, iade politikası, hazırlık süresi, üretim ortakları, who/when made, malzemeler. Boş kalanlar için Ayarlar'daki varsayılanlar kullanılır.
- **Kişiselleştirme:** çok tasarımlı SKU'larda alıcı tasarımı seçer. Etsy açılır listeyi reddederse otomatik olarak İngilizce tek metin sorusuna geçilir: "Design number" / "Enter the design number (1-N)".
- **Medya ve boş mockup eşleştirme:** sabit fotoğraf/video; global **Boş mockuplar** kütüphanesinden her renge mockup bağlama (otomatik eşleştir, süzgeçli ekle, sıralama, **ana görsel yıldızı**), tişört türü ↔ beden kuralı. Eksik renkler uyarılır. Bağlantılar anında kaydedilir; profil kopyalanırken de taşınır.
- **Baskı kutusu düzenleyicisi** (Boş mockuplar sayfasında): taşıma, boyutlandırma, **döndürme**, **4 köşe perspektif**, kutu başına **gölge** ve **kırışıklık**, örnek tasarımla canlı önizleme, **Otomatik bul** (göğüs bölgesi önerisi).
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

## Katalog: Sezon takvimi (`/bolumler/takvim`)

ABD Etsy sezonlarına göre ne zaman hazırlık yapacağını gösterir (Bölümler sayfasının başlığındaki düğmeden ve kenar çubuğundan açılır).

- **Sezonlar:** Yılbaşı, Super Bowl (Şubat'ın 2. Pazarı), Sevgililer Günü, St. Patrick's Günü, Paskalya (computus ile hesaplanır), Öğretmenler Haftası (Mayıs'ın ilk Pazartesi'si), Anneler Günü (Mayıs'ın 2. Pazarı), Mezuniyet (20 Mayıs), Memorial Day (Mayıs'ın son Pazartesi'si), Pride (1 Haziran), Babalar Günü (Haziran'ın 3. Pazarı), 4 Temmuz, Okula dönüş (1 Ağustos), Labor Day (Eylül'ün ilk Pazartesi'si), Halloween, Şükran Günü (Kasım'ın 4. Perşembesi), Black Friday / Cyber Monday ve Noel. Tarihler her yıl için kurala göre hesaplanır.
- **Hazırlık süresi:** Halloween 60, Noel 75, diğerleri 45 gün (alıcı aramaları bayramdan haftalar önce yükselir).
- **Zaman çizelgesi:** bugünden itibaren 12 ay. Her sezon için tarih, kalan gün, "hazırlık başlangıcı", bağlı bölümler, SKU sayısı ve uygulama ilanları (taslak / aktif) görünür. Durum: **Hazırlık zamanı** (hazırlık penceresinin içinde), **Yaklaşıyor**, **Geçti** (bayramdan sonra 14 gün görünür kalır).
- **Bölüm ↔ sezon eşleşmesi:** Ayarlar tablosunda (`section_seasons`, JSON) tutulur; şema değişmez. Bölüm adından ve kodundan otomatik önerilir (ör. Halloween / `HAL` → Halloween, Christmas / Xmas / `CHR` → Noel); sayfanın altındaki listeden değiştirilir, "Sezon yok" seçilebilir, "Otomatik öneri" ile öneriye dönülür. Bir bölüm tek sezona bağlıdır.
- **Yapılacaklar:** hazırlık penceresine girmiş ve bağlı bölümlerinde 10'dan az uygulama ilanı olan sezon için görev çıkar.

## Katalog: Marka kataloğu (`/katalog/markalar`)

Yalnızca **Comfort Colors** (1717, 6014, 1566) ve **Gildan** (5000, 64000, 18000, 18500) kullanıldığı için bu 7 boş ürün modeli uygulamaya **sabit veri** olarak gömülüdür (`src/lib/brand-catalog/data.ts`). Her model: kumaş, gramaj, kalıp, özellikler, bedenler, ölçü tablosu (inç) ve renkler. **Her şey yereldir; Etsy'ye hiçbir çağrı yapılmaz.**

- **Liste:** modeller markaya göre gruplanmış kartlar (kumaş, gramaj, kalıp, bedenler, renk sayısı). Karta tıklayınca model sayfası açılır (`?style=cc-1717`).
- **Model sayfası:**
  - **Renk ızgarası:** koyu/açık/tümü süzgeci, arama, renk adı + tahmini renk noktası + ton rozeti; koyu/açık ayrımı belirsiz renkler uyarı simgesiyle işaretlenir. **Renk noktaları marka fotoğraflarından tahminidir** (yalnızca ekranda göstermek içindir; veritabanına yazılmaz). Ton (açık/koyu) bir önerisidir; senin mevcut tonların her zaman geçerlidir. Seçim yardımcıları: tümünü / koyuları / açıkları seç, temizle. Varsayılan seçim boştur.
  - **Beden ölçüleri:** genişlik, boy, kol; **inç / cm** düğmesi.
  - **Boş mockup renklerine ekle:** seçili renklerden kütüphanede olmayanlar katalog tonuyla eklenir (ad büyük/küçük harf ve boşluktan bağımsız eşleşir; var olanlar atlanır, tonları değişmez). Mevcut renk sıralama kipi uygulanır. Eklenen/atlanan sayısı bildirilir.
  - **Bu modelden profil oluştur:** yeni, **pasif** ve yerel bir profil açılır (ör. "Comfort Colors 1717 Tee"): 1. varyasyon **Size** = modelin bedenleri, 2. varyasyon **Color** (renk olarak işaretli) = seçili renkler, tonları katalogdan (kütüphanede aynı renk varsa onun tonu). Açıklama şablonu yeni kodları içerir. Sonra profil düzenleyicisi açılır. Beden × renk en fazla 400 olabildiğinden bir modelde seçilebilecek renk sayısı sınırlıdır (ör. 8 bedenli Gildan 5000 için 50). **Etsy'nin 20 karakterlik değer sınırı** nedeniyle "Heather Military Green" gibi uzun adlar profilde ve kütüphanede "Hthr Military Green" biçiminde kısaltılır; katalog bu kısaltmayı aynı renk sayar.
  - **Renk uyumu:** modelin renklerinden Boş mockuplar kütüphanesinde **olmayanlar** (hangi boş mockupları çekeceğin/yükleyeceğin) ve kütüphanede olup bu modelin **sunmadığı** renkler.
- **Profil ↔ katalog bağlantısı:** profil düzenleyicisinin **Ürün** adımında **Boş ürün modeli** seçilir (yok + 7 model; profilde `catalogStyle`). Seçiliyken açıklama/başlıkta şu kodlar çözülür (model yoksa boş gelir):
  - `{size_chart}` — düz metin ölçü tablosu (inç ve cm; profilin sunduğu bedenlerle sınırlı, eşleşen beden yoksa tümü). Etsy açıklaması düz metin olduğu için tablo satır satırdır.
  - `{fabric}` — kumaş satırı. `{brand}` — örn. "Comfort Colors 1717". `{care}` — kısa bakım metni (Comfort Colors: garment-dyed notu; Gildan: standart pamuk).
  - Kodlar tıklanabilir kod çiplerinde TR/EN/DE açıklamalarıyla listelenir. Profil dışa/içe aktarmasında `catalog_style` sütunu taşınır (sütun hiç yoksa mevcut değer korunur; boş hücre temizler).
- **Renk noktaları:** Boş mockuplar renk listesinde ve profildeki renk değerlerinin yanında katalogdan **ada göre** küçük bir renk noktası görünür; katalogda olmayan renkte nokta yoktur.

## Katalog: Boş mockuplar (`/bos-mockuplar`) ve Mockup üret (`/mockup`)

- **Boş mockuplar:** global kütüphane. Her mockup bir kütüphane rengine bağlıdır (Renk - Tişört türü - Cinsiyet - Tasarım yeri - Görünüm - Açıklama) ve ön/arka/cep/omuz/kol/yaka için birden çok baskı kutusu taşıyabilir. Seçenek listeleri **Ayarlar → Boş mockup seçenekleri** kartından yönetilir. Drive'dan toplu içe aktarma vardır.
- **Mockup üret:** mevcut SKU'lar için SKU × profil çiftlerinden taslak ilan ve görsel üretir (sihirbazın 2. adımıyla aynı bileşen). Mürekkep tonuyla uyumsuz renkler atlanır, zaten var olan çiftler tekrar oluşturulmaz.
  - **Filtreler:** çizilen görseller Tişört türü, Cinsiyet, Görünüm ve Tasarım yeri çoklu seçimleriyle süzülür; "Tümünü seç / temizle" yalnızca görünenlere uygulanır.
  - **Mockup'lar tarayıcıda çizilir:** tasarım baskı kutusuna döndürme, perspektif, gölge ve kırışıklıkla yerleştirilir. **Önce hepsini çiz**, sonra her ilana girecek görselleri seç; **Hepsini sırayla Drive'a yükle** görselleri `SKU klasörü / <profil adı>` altına yükleyip taslaklara bağlar (yarıda kalırsa devam eder).
  - **Etsy varyasyon görselleri:** renk varyasyonlu ilan Etsy'ye gönderilirken her rengin ilk mockup görseli o rengin varyasyon görseli yapılır; hata verirse gönderim başarısız sayılmaz, uyarı yazılır.
- **Mockup yerleşimleri:** Ön Yüz, Arka Yüz, Sağ/Sol Kol İçi, Sağ/Sol Kol Dışı, Yaka. Her yerleşim kendi tasarım dosyasını basar (`_back`/`_arka`, `_sagkolic`, `_solkolic`, `_sagkol`/`_kol`, `_solkol`, `_yaka`). **Full Size / Mini Size** (Mini'de tasarım kutunun %15–80'i), 6 hizalama düğmesi, **kutuları diğer mockup'lara uygula**.

## Katalog: Arka plan temizle (`/katalog/arka-plan`)

Eski "Vektöre çevir" sayfasının yerini aldı (`/katalog/vektor` buraya yönlenir). Vektörleştirme, Vectorizer.ai rotası/ortam değişkenleri ve `imagetracerjs`, `jspdf`, `svg2pdf.js` bağımlılıkları kaldırıldı. Sayfa **yalnızca** arka plan kaldırma, leke/hale temizleme ve boşluk kırpma yapar; **tamamen tarayıcıda ve ücretsiz** çalışır (Web Worker, tam çözünürlüklü RGBA, yinelemesiz tarama; ~6000 px görsel birkaç saniyede).

- **Girdi:** PNG/JPG/WEBP, çoklu dosya (kuyruk), SKU tasarımından seçme. Dosya başına en fazla 40 MB, uzun kenar en fazla 8000 px.
- **Mod:** Otomatik (algılama sonucu gösterilir: zaten şeffaf / düz zemin + renk / karmaşık), Düz zemin, Karmaşık zemin (yapay zekâ), Sadece temizle + kırp. Algılama: kenarın ≥%50'si şeffafsa şeffaf; kenarın ≥%95'i tek renge (Lab ΔE ≤ 10) yakınsa düz zemin; tüm görselde ≥%2 şeffaf piksel varsa şeffaf; aksi karmaşık (`src/lib/bgclean/detect.ts`).
- **Renk anahtarı (düz zemin):** zemin rengi otomatik ya da **damlalıkla** önizlemeden seçilir; **tolerans** algısal Lab (ΔE76) uzaklığıdır (varsayılan 14). Varsayılan: yalnızca görsel kenarına bağlı zemin silinir (4 komşulu, yığın tabanlı flood fill); harf içleri (O, A, B) korunur. **"İçteki aynı renkleri de sil"** işaretlenirse kapalı alanlardaki anahtar renk de silinir — bu her seferinde kullanıcı seçimidir. **Kenar rengi temizliği**: silinen bölgeye komşu 2 halka pikselde alfa anahtara uzaklıktan kestirilir ve renk `p = a·F + (1−a)·K` denkleminden un-premultiply edilir (beyaz/renkli hale kalmaz).
- **Yapay zekâ (karmaşık zemin):** `BritishWerewolf/IS-Net` (IS-Net general-use / DIS, **Apache-2.0**; model kartında `license: apache-2.0`), `@huggingface/transformers` ile tarayıcıda; ~179 MB fp32 (WebGPU varsa onunla, yoksa WASM). BiRefNet Lite (MIT) denendi ama Intel iGPU'da WebGPU "17 storage buffers" sınırına, WASM'da bellek yetersizliğine (bad_alloc) takıldığı için kullanılmadı. İlk kullanımda indirilir (arayüzde boyut ve ilerleme), sonra tarayıcı önbelleğinden gelir. 1024×1024'te çalışır; maske tam çözünürlüğe bilineer büyütülüp alfa olarak uygulanır, sonra aynı temizlik adımları çalışır. Etiket: "Yapay zekâ modeli tarayıcında çalışır, ücretsiz". Lisansı kısıtlı modeller (BRIA RMBG, @imgly) kullanılmaz.
- **Temizlik (hepsi açılıp kapanır):** soluk alfa gürültüsünü sil (varsayılan alfa < 12); **leke sil** (alfası > 0 olan 8 komşulu parçalardan N pikselden küçükler; varsayılan N = görsel alanının %0,002'si, 4000×4000'de 320, elle de ayarlanır; silinen parça sayısı gösterilir, önizlemede **kırmızı kaplama**); **küçük delikleri doldur** (varsayılan KAPALI: harf içleri kalır); **hale temizliği** (alfayı 0/1/2 px erit); **kenarları sertleştir (DTF)** (alfa %50'de ikili, varsayılan KAPALI).
- **Kırp:** alfası gürültü eşiğinin üstündeki piksellerin sınır kutusuna, **kenar boşluğu sıfır**, yeniden boyutlandırma yok. Çıktı özgün çözünürlüktedir.
- **Önizleme:** önce/sonra, senkron kaydırma, %100–400 yakınlaştırma (sonuç, özgün koordinatlarda kesikli çerçeveyle gösterilir), zemin: damalı / beyaz / siyah / seçilebilir tişört rengi. İstatistik: özgün → kırpılmış boyut, kırpılan boşluk %, silinen leke, doldurulan delik, algılanan zemin rengi.
- **Çıktı:** `<ad>_temiz.png`, şeffaf, **300 ppi** (`pHYs` 11811 px/m, `src/lib/bgclean/png-phys.ts`, CRC'li, testli). Tek tek indir ya da kuyruğun tamamını **ZIP** (fflate) indir. Kuyruk: aynı ayarlarla hepsini işle, dosya başına durum.
- **SKU klasörüne kaydet:** kaynak SKU tasarımıysa PNG, SKU klasörü içindeki **`Temiz`** alt klasörüne yüklenir (tarayıcıdan doğrudan Drive'a). Özgün dosya değiştirilmez/silinmez. Günlüğe `upload.bgclean` yazılır.
- Kod: `src/lib/bgclean/` (`detect`, `keying`, `cleanup`, `trim`, `mask`, `pipeline` saf ve testli; `clean.worker.ts`, `segment.worker.ts`, `browser.ts`), arayüz `src/components/bgclean/bgclean-tool.tsx`. i18n: `bgclean-parts` (TR/EN/DE).

## Sistem

### Sağlık ve senkron (`/sistem/saglik`)

Tüm senkronlar tek yerde. Her kontrol önce **ne değişecek** listesini gösterir; yalnızca onayladıkların uygulanır. Uygulamadan önce durum yeniden kontrol edilir. **Hepsini kontrol et** hepsini bir arada çalıştırır; her tür için son çalışma zamanı ve bekleyen sayısı görünür.

| Senkron | Ne yapar |
| --- | --- |
| Bölümler ↔ Etsy | Yerel bölümleri Etsy bölümleriyle eşleştirir |
| Etsy kargo / iade / hazırlık | Seçili Etsy kimliklerinin hâlâ var olduğunu kontrol eder |
| Drive klasörleri | Bölüm, profil ve SKU klasörlerini doğrular; eksikleri oluşturur, adları düzeltir |
| Boş mockuplar | Kütüphanenin boş mockup dosyalarını Drive'la karşılaştırır; adları kurala göre düzenler |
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
- **Senkron ve içe aktarma:** **Etsy'den İçe Aktar** (salt okunur) ve Sağlık ve senkron sayfasına bağlantı. (Eski Ayarlar senkron kartı kaldırıldı.)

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
