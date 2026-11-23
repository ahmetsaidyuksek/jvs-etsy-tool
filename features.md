# Özellikler

Bu panel, Etsy mağazası için tişört ve benzeri baskılı ürün ilanlarını hazırlar ve Etsy'ye **taslak** olarak gönderir. Akış kısaca şöyledir: tasarım yükle → profil (ürün tipi) seç → mockup üret → taslak ilan → Etsy'ye gönder.

Adım adım kullanım için bkz. [how-to-use.md](how-to-use.md). Kurulum ve ortam değişkenleri [README.md](README.md) dosyasında.

---

## Güvenlik kuralları (her yerde geçerli)

- **Mağazadan içe aktarılan ilanlar ve bölümler kalıcı olarak salt okunurdur.** Uygulama bunları Etsy'de asla güncellemez ya da silmez. "Uygulamadan kaldır" yalnızca yerel kaydı siler.
- **Yalnızca uygulamanın oluşturduğu ilanlar** Etsy'ye gönderilebilir.
- **Yayınlama kapalıdır:** yeni ilanlar Etsy'ye her zaman **taslak** gider. Yayına almayı Etsy panelinden sen yaparsın.
- Kilitler kodda tek yerde durur: `src/lib/etsy/write-guard.ts` (yazma açık, toplu gönderim açık, yayınlama kapalı) ve `src/lib/etsy/ownership.ts` (sahiplik kilidi).
- **Senkronlar Drive'da hiçbir dosyayı silmez.** Her senkron önce bir önizleme gösterir; yalnızca işaretlediğin maddeler uygulanır.
- **Drive'dan elle sildiğin dosyaların kayıtları** senkronda "Veritabanından silinecek" olarak işaretli gelir ve uygulayınca veritabanından silinir. Ön dosyası silinen tasarım tümüyle silinir ve kalan tasarımlar yeniden numaralanır. Son tasarımı giden SKU, ilanı yoksa SKU olarak da silinir.

---

## Panel (`/`)

- Etsy ve Drive bağlantı durumu.
- Yerel ilan sayıları: Etsy'ye hiç gönderilmemiş, değişmiş, hatalı, eşit. Her sayı ilgili filtreli listeye götürür.
- Etsy Ads açık ilan sayısı.

## İlanlar (`/listings`)

Tek sayfa, iki görünüm: **Liste** ve **Tablo** (`?view=table`). Eski `/bulk` adresi `/listings?view=table`'a yönlenir. Filtre çubuğu (arama, senkron, durum, kaynak, bölüm, profil, hazırlık, Ads, Etsy'de yok) ve seçim iki görünümde de ortaktır; seçili ilanlar için Etsy'ye gönder, toplu değişiklik, kopyala ve sil her iki görünümde kullanılabilir. Başlıkta tek ana eylem **Yeni ürün**; senkron, içe aktarma, Excel'e aktarma ve şablon "…" menüsündedir.

- Tüm ilanlar: durum, kaynak (uygulama / içe aktarılan), bölüm ve Ads filtreleri.
- **Tüm listeleri senkron et:** Etsy'den ilanları okur. Yeni içe aktarılanları ekler, içe aktarılanları günceller, uygulama ilanlarının yalnızca durumunu yeniler. Etsy'de artık bulunmayanları işaretler. **Etsy'ye hiçbir şey yazmaz.**
- **İlan detayı (`/listings/[id]`):**
  - Başlık, açıklama, etiketler, malzemeler, kategori ve kategori özellikleri, kargo, iade, hazırlık süresi.
  - **Genel varyasyonlar:** en fazla 3 varyasyon (ör. Size, Color, Style), açılır-kapanır paneller. Fiyat kipi *Değişmez* / *<varyasyon>'a göre* / *Tüm kombinasyonlar*; 2B kombinasyon tablosu (3. varyasyon varsa sekmeler), her kipte kombinasyon aç/kapat. Ürün sınırı 3 varyasyonda 2500 (fiyat tüm kombinasyonlara bağlıysa 400), diğerlerinde 400. İsteğe bağlı değer başına adet/SKU. İçe aktarılan ilanlarda salt okunur.
  - Görseller ve video sırası, kişiselleştirme.
  - **Ads anahtarı:** ilanın Etsy Ads'te olup olmadığını yerelde takip eder ve Etsy Ads sayfasına bağlantı verir. Etsy'nin Ads API'si olmadığı için Etsy'deki ayarı sen değiştirirsin.
  - **Deneme: Etsy'ye ne gidecek?** Hiçbir şey göndermeden Etsy'ye gidecek isteğin tamamını gösterir.
  - **Kaydet ve Etsy'ye Gönder:** ilk gönderimde Etsy'de yeni taslak oluşturur, sonrakilerde aynı taslağı günceller.
  - Profile bağlı ilan, profil değişince güncellenir. İlanda elle değişiklik yapınca ilan profilden kopar; **Profile geri bağla** ile yeniden bağlanır.

## Tablo görünümü (`/listings?view=table`, eski Toplu Düzenle)

- Excel benzeri tablo: hücre düzenleme, klavyeyle gezinme, Excel'den kopyala-yapıştır.
- `.xlsx` / `.csv` içe aktarma (şablon indirilebilir) ve Excel'e dışa aktarma.
- **Toplu Değişiklik:** fiyat (sabit / yüzde / tutar, .99 yuvarlama), adet, etiket, kategori, durum, kargo, iade.
- Varyasyon sütunları: `variation_1..3_name/values` (en fazla 3 varyasyon; fiyat yalnızca 1. varyasyonda, `variation_1_prices`). Kombinasyon bazlı fiyat ilan sayfasında girilir.
- **Seçilenleri Etsy'ye Gönder:** aynı anda 2 ilan gönderilir. İptal edilebilir; hatalılar **Hatalıları tekrar dene** ile yeniden gönderilir.
- **Sütunlar** menüsüyle sütun gizleme/gösterme.

## Profiller (`/profiles`)

Profil, bir ürün tipinin (ör. Comfort Colors tişört) ilan şablonudur. Profil adı ilanlarda hiçbir zaman görünmez.

- **Temel bilgiler:** başlık eki, İngilizce açıklama şablonu, adet, not, aktif/pasif.
- **Şablon kodları:** Başlık ve açıklamada kullanılabilir. Etsy'ye gönderim anında canlı olarak doldurulur; şablon ilanda olduğu gibi kalır, önizlemede doldurulmuş hâli görünür.
  - Kodlar: `{title}` `{sku}` `{design}` `{section}` `{designs}` `{colors}` `{sizes}` `{price}` `{min_price}`.
  - Açıklama sınırı 13.000 karakterdir.
- **Varyasyonlar (en fazla 3):**
  - Her varyasyonun adı ve sıralı değer listesi vardır; en fazla biri **renk** olarak işaretlenir.
  - Renk değerleri *açık* ya da *koyu* olarak işaretlenir.
  - Açık mürekkepli tasarımlar yalnızca koyu kıyafetlere, koyu mürekkepliler yalnızca açık kıyafetlere gider.
- **Fiyat neye göre değişsin** (Etsy'deki gibi): *Değişmez*, *<varyasyon adı>'na göre* (her varyasyon için), *Tüm kombinasyonlar*. Maliyet de aynı kipi izler.
- **Birleşik fiyat tablosu:**
  - Satırlar 1., sütunlar 2. varyasyon; 3. varyasyon varsa her değeri için sekme (+ "Tümü"). Her hücreye fiyat girilebilir, ayrıca her kombinasyon açılıp kapatılabilir (Etsy'de olmayan kombinasyonlar kapatılır).
  - Satır ve sütun başlıkları altındaki tüm hücrelere toplu fiyat yazar.
  - Öncelik sırası: kombinasyon > 1. varyasyon değeri > 2. > 3. > baz fiyat.
  - Kip değişince kullanılmayan fiyatlar silinmez, saklanır.
- **Maliyet ve kâr:** Etsy ücretleri düşülmüş net kâr ve marj. Ücret oranları Ayarlar'dan değiştirilir.
- **Etsy ayarları:** kategori ve kategori özellikleri, kargo profili, iade politikası, hazırlık süresi, üretim ortakları, who/when made, malzemeler. Boş kalanlar için Ayarlar'daki varsayılanlar kullanılır.
- **Kişiselleştirme:** çok tasarımlı SKU'larda alıcı tasarımı seçer. Etsy açılır listeyi reddederse otomatik olarak İngilizce tek metin sorusuna geçilir: "Design number" / "Enter the design number (1-N)".
- **Medya:**
  - Tüm ilanlara eklenen sabit fotoğraf ve video.
  - **Boş mockup'lar:** global **Boş Mockuplar** kütüphanesinden profile bağlanır: profilin **Boş mockup eşleştirme** sekmesinde her renge mockup eklenir/kaldırılır/sıralanır (**Ekle** seçicisi süzgeçli; **Otomatik eşleştir** ve "Aynı adlı N mockup — bağla" önerisi adı renkle aynı olanları, büyük/küçük harf fark etmeden bağlar; adı farklı mockup elle bağlanınca profil rengi geçersiz kılma olarak saklanır; yüklenmiş mockup'ı olmayan renkler uyarılır ve Mockup sayfasında da gösterilir; renk varyasyonu yoksa tek "Tüm ürün" kovası). Profil sayfasında **Bağlı ilanlar** da sekmedir. Her mockup bir kütüphane rengine bağlıdır ve ön/arka/cep/omuz/kol/yaka için birden çok baskı kutusu taşıyabilir.
  - **Ana görsel (yıldız):** bağlantı kartındaki yıldız, o mockup'ı **bu profilde** ana görsel yapar (profil + renk başına en fazla bir tane; yenisi aynı renkteki eskisini kaldırır). Mockup sayfasında ana görselden üretilen görsel ilanda **ilk sıraya** konur (birden çok ana görsel varsa bağlantı sırasına göre) ve varsayılan seçimde o tasarım için tercih edilir.
  - **Tişört türü ↔ beden:** türü dolu bir mockup (örn. "Long Sleeve") bir profilde yalnızca profilin beden değerlerinden biri o türle başlıyorsa ("Long Sleeve / M") kullanılır; türü boş mockup her yerde kullanılır. Bedenleri hiçbir tür adıyla başlamayan profillerde (S, M, L) eleme yapılmaz. Atlanan mockup'lar Mockup sayfasında not olarak gösterilir.
- **Baskı kutusu düzenleyicisi:**
  - Taşıma, boyutlandırma, **döndürme** (tutamaç veya derece girişi) ve **4 köşe perspektif** modu.
  - Kutu başına **gölge** ve **kırışıklık** kaydırıcıları: kumaşın ışığı ve kıvrımları tasarıma da geçer.
  - Örnek tasarımla **canlı önizleme**.
  - **Otomatik bul:** fotoğraftaki tişörtü bulup göğüs bölgesi için bir kutu önerir. Onaylayabilir ya da düzeltebilirsin.
- **Değişiklikleri ilanlara yay:** profil kaydedilince bağlı ilanlara neyin değişeceği önizlenir.
- **İçe/dışa aktarma** (`.xlsx`/`.csv`): en fazla 3 varyasyon kayıpsız taşınır (`variation_N_*`, `price_vary_on`, `combo_prices`, `combo_costs`, `disabled_combos`; ayrıntı README ve şablonun Rehber sayfasında). Eski beden/renk sütunlu dosyalar aynen içe aktarılır.

## Bölümler (`/bolumler`)

- **Bölüm,** Etsy'deki shop section'dır. Her bölümün 2–6 harflik bir kodu vardır (ör. Halloween → `HAL`).
- **SKU** kodu `HAL-0001` biçimindedir. Silinen SKU'ların numaraları önce doldurulur (ör. 7 silinmişse yeni SKU 7 olur, sonraki 11'den devam eder); bölüm boşalırsa 1'e döner. Bir SKU 1..N tasarım içerir; her tasarımın bir ön dosyası ve isteğe bağlı arka/kol dosyası olur.
- **Drive düzeni:** `<ana klasör> / <Bölüm> / <SKU> / CHR-0001 - 1.png`, `... - 1 - arka.png`, `... - 1 - kol.png`.
- **Bölüm sayfası:** SKU kartları, mürekkep filtresi ve arama.
- **SKU sayfası** (`/bolumler/[id]/sku/[skuId]`):
  - Tasarımları yeniden sıralama (Drive dosyaları da yeniden adlandırılır).
  - Tasarım ekleme ve silme (silinen dosyalar çöpe gider), mürekkep tonu.
  - Dosyayı **Değiştir:** kalite ve kopya kontrolleriyle.
  - Arka/kol dosyası ekleme ya da kaldırma, notlar.
  - **Başka bölüme taşı:** SKU yeni bölümde yeni numara alır. Drive klasörü ve dosya adları güncellenir; bağlı ilanların bölümü değişir, Etsy'de olanlar "değişti" olarak işaretlenir. Önce önizleme gösterilir.
- Yeni bölümler, ilk ilanları gönderildiğinde Etsy'de otomatik oluşturulur.

## Yeni ürün sihirbazı (`/yeni-urun`)

- Üstte adım çubuğu: **1 Yükle → 2 Mockup → 3 Metin → 4 İncele ve gönder.** Durum adreste tutulur (`?step=`, `section`, `skus`, `listings`); sayfa yenilense ya da bağlantı paylaşılsa kaldığın yerden devam edilir.
- **1 Yükle:** aşağıdaki "Tasarım Yükle" akışının aynısı. Bitince "Devam: Mockup" yüklenen SKU'larla 2. adımı açar. `/tasarim-yukle` bu adıma yönlenir.
- **2 Mockup:** SKU'lar önceden seçili gelir. Profiller akıllı seçilir: o bölümde en son kullanılanlar, yoksa bölümdeki ilanlarda kullanılanlar, yoksa tek aktif profil. **Üret ve Drive'a yükle** tek düğmeyle çizer, varsayılan kurallarla (ana görsel önce) görselleri seçer, Drive'a yükler ve taslak ilanları oluşturur. **Ayrıntılı seçim** açılırsa tüm ızgara görünür ve görselleri elle seçersin. Yarıda kalırsa "Kaldığı yerden devam et" yalnızca bitmemiş çiftleri işler.
- **3 Metin:** yeni taslak ilanların tablosu: başlık, etiket sayısı, şablondan çözülmüş açıklama önizlemesi. Başlık ve etiketler satır içinde düzenlenir; **toplu başlık kalıbı** (`{sku}`, `{section}`, `{colors}` ... kodları) ve **Kütüphaneden etiket ekle** vardır. Yapay zekâ yoktur; metinler profil şablonu ve etiket kütüphanesinden gelir.
- **4 İncele ve gönder:** ilan başına yayına hazırlık özeti, **Deneme** ve **Etsy'ye taslak olarak gönder** (mevcut toplu gönderim penceresi). Kritik sorunlu ilanlar eskisi gibi gönderilmez. Bitince İlanlar'da bu ilanlara (`/listings?ids=...`) ve "Yeni ürün daha"ya bağlantı çıkar.
- **Mockup üret** (`/mockup`) mevcut SKU'lar için aynı sadeleştirilmiş bileşenle çalışmaya devam eder.

## Tasarım Yükle (`/tasarim-yukle`, artık Yeni ürün sihirbazının 1. adımı)

- Dosyalar (PNG/JPG/WEBP, dosya başına en fazla 100 MB, bir seferde en fazla 300 dosya) **tarayıcıdan doğrudan Drive'a** yüklenir.
- **Klasör sürükle** ya da **Klasör seç:**
  - Dosyalar adlarındaki eklere göre tasarımlara ve rollere ayrılır: `_front/_back/_sleeve`, `ön/arka/kol` vb.
  - "Her alt klasör ayrı SKU" seçeneği vardır.
  - 30'dan fazla tasarım otomatik olarak birden çok SKU'ya bölünür.
- **Gruplamayı düzenleme:** birleştir, ayır, taşı, sırala, rol değiştir.
- **Otomatik kontroller** (tarayıcıda, arka planda çalışır):
  - **Mürekkep tonu önerisi:** açık / koyu / her ikisi. Seçimin öneriyle uyuşmazsa uyarı çıkar.
  - **Kalite kontrolü:** çözünürlük ve baskı boyutu için uyarılar.
  - **Şeffaf kenar kırpma:** tasarımın etrafındaki boş alanı keser.
  - **Kopya tespiti:** daha önce yüklenmiş aynı dosyayı yakalar. "Yine de yükle" seçeneği vardır.
- **Tişört önizlemesi:** her tasarım koyu ve açık tişört zemininde gösterilir.
- Yükleme sırasında dosya başına ilerleme gösterilir; başarısız dosyalar **Tekrar dene** ile yeniden yüklenir.
- Bitince **Bu SKU'lar için mockup üret** düğmesi çıkar. Mockup sayfası o SKU'lar seçili açılır.

## Mockup (`/mockup`)

- Bölüm → SKU'lar → profiller seçilir; seçilen her SKU × profil çifti için taslak ilan oluşturulur. Mürekkep tonuyla uyumsuz renkler atlanır, zaten var olan çiftler tekrar oluşturulmaz.
- **Mockup sayfası filtreleri:** çizilen görseller Tişört türü, Cinsiyet, Görünüm ve Tasarım yeri çoklu seçimleriyle süzülür; "Tümünü seç / temizle" yalnızca süzgece uyan (görünen) görsellere uygulanır, gizli görsellerin seçimi korunur. Filtre durumu o çalışmaya özeldir.
- **Etsy varyasyon görselleri:** uygulamanın kendi ilanı Etsy'ye gönderilirken, renk varyasyonu olan ilanda her renk için o renkteki ilk (sıradaki) mockup görseli Etsy'de o rengin varyasyon görseli yapılır (görseller ve envanter gönderildikten sonra; Etsy `updateVariationImages`). Renk bilgisi mockup görselinde saklanır. Görseli olmayan renkler atlanır; hata verirse gönderim başarısız sayılmaz, uyarı yazılır. Deneme planında "Black → görsel 3" gibi gösterilir. İçe aktarılan ilanlar yine salt okunurdur.
- **Mockup'lar tarayıcıda çizilir:** tasarım boş mockup'ın baskı kutusuna döndürme, perspektif, gölge ve kırışıklıkla yerleştirilir.
- **Önce hepsini çiz:** tüm kombinasyonlar tek ekranda gösterilir. Her ilana hangi görsellerin gireceğini seçersin.
- **Hepsini sırayla Drive'a yükle:** görseller `SKU klasörü / <profil adı>` altına sırayla yüklenir ve taslaklara bağlanır. Yarıda kalırsa kaldığı yerden devam eder.
  - **Seçilmeyenleri de Drive'a kaydet** ve **Önceki mockup'ları çöpe taşı** seçenekleri vardır.
- Sonra **Toplu Düzenle**'de eşitlenmemiş ilanlar açılır ve Etsy'ye gönderilir.

## Ayarlar (`/settings`)

- **Etsy bağlantısı:** OAuth ile bağlanma, bağlantı testi, **Etsy'den İçe Aktar** (salt okunur içe aktarma).
- **Varsayılan listeleme ayarları:** kategori, kargo profili, iade politikası, hazırlık süresi vb.
- **Etsy ücretleri:** listeleme, işlem, ödeme işleme ve Offsite Ads oranları.
- **Google Drive:**
  - Bağlanma, bağlantı testi ve bağlantıyı kesme.
  - **Ana klasörü seç** (Google Picker). İstenirse mevcut klasörler yeni ana klasöre taşınır.
- **Senkron kartı:** **Hepsini senkron et** ve tek tek senkronlar.

## Senkron düğmeleri

Her senkron önce bir plan gösterir: oluşturulacak, güncellenecek, yeniden adlandırılacak, eksik olanlar. Yalnızca seçtiğin maddeler uygulanır. Uygulamadan önce durum yeniden kontrol edilir.

| Senkron | Ne yapar |
| --- | --- |
| Bölümler ↔ Etsy | Yerel bölümleri Etsy bölümleriyle eşleştirir |
| Etsy kargo / iade / hazırlık | Seçili Etsy kimliklerinin hâlâ var olduğunu kontrol eder |
| Drive klasörleri | Bölüm ve SKU klasörlerini doğrular; eksikleri oluşturur, adları düzeltir |
| Boş mockuplar | Kütüphanenin boş mockup dosyalarını Drive'la karşılaştırır; adları yeni kurala göre düzenler ve eski profil klasörlerindekileri `Boş Mockuplar` klasörüne taşır |
| Sabit fotoğraf / video | Profil medyasını Drive'la karşılaştırır |
| Tasarım dosyaları | SKU dosyalarını Drive'la karşılaştırır |
| Üretilen mockuplar | İlanlara bağlı mockup görsellerini Drive'la karşılaştırır |
| Tüm listeleri senkron et | Etsy'den ilanları okur (yukarıda) |

Uygulama yalnızca `drive.file` iznini kullanır, yani Drive'a **elle** koyduğun dosyaları kendiliğinden göremez. Bunlar **Drive'dan ekle** (Google Picker) düğmeleriyle uygulamaya alınır.

---

## Admin paneli (`/admin`)

- Sitede bağlantısı yoktur; adres çubuğuna `/admin` yazınca açılır, arama motorlarına kapalıdır.
- Ayrı şifreyle girilir (`ADMIN_PASSWORD`, en az 12 karakter). Oturum 8 saat sürer.
- Tüm veritabanı tabloları satır sayılarıyla listelenir. Satırlarda arama, sıralama ve sayfalama yapılır; bir satır düzenlenebilir ya da onayla silinebilir.
- Token ve secret gibi gizli alanlar maskeli gelir; görmek için ayrıca "göster"e tıklamak gerekir.
- Canlı sitede yapılan değişiklikler doğrudan gerçek veritabanına (Turso) yazılır.

## Mockup yerleşimleri

- Kutu düzenleyicide 7 yerleşim düğmesi var: Ön Yüz, Arka Yüz, Sağ Kol İçi, Sol Kol İçi, Sağ Kol Dışı, Sol Kol Dışı, Yaka.
  - Dolu düğme o yerleşimin kutusunu seçer.
  - Boş düğme o yerleşim için yeni bir kutu ekler.
- Her yerleşim kendi tasarım dosyasını basar. Dosya adı ekleri: `_back`/`_arka`, `_sagkolic`, `_solkolic`, `_sagkol`/`_kol`, `_solkol`, `_yaka`.
- **Full Size / Mini Size:** Mini'de tasarım kutunun %15–80'i kadar olur (varsayılan %35).
- **6 hizalama düğmesi:** Tasarımı kutunun içinde sola, ortaya, sağa, üste, dikey ortaya ya da alta yaslar.
- **Kutuları diğer mockup'lara uygula:** Aynı açıdan çekilmiş mockup'lara kutuları tek seferde kopyalar.

## Silinenler (`/silinenler`)

- Silinen her şey 30 gün burada durur ve tek tıkla geri yüklenir. Süresi dolanlar her gece kalıcı olarak silinir; bunun için `CRON_SECRET` gerekir.
- Ne silinebilir:
  - **Tasarım:** SKU'nun ilanı olsa da silinir; kalan tasarımlar yeniden numaralanır.
  - **SKU:** İlanlarıyla birlikte silinir.
  - **Bölüm:** İçindeki her şeyle birlikte silinir.
  - **Diğerleri:** İlanlar, üretilmiş mockup'lar, profiller ve medya.
- **Toplu silme:** Bölüm sayfasında, listelemelerde, profillerde, medyada ve üretilen mockup'larda var.
- **Onay:** Bölüm silerken adını, 10'dan fazla öğe silerken `SIL` yazman gerekir.
- **Etsy taslakları:** İstersen Etsy'deki taslaklar da silinir. Yalnızca hâlâ taslak durumunda olanlar silinir.
- **Drive dosyaları:** Drive çöp kutusuna taşınır.

## Yayına hazırlık

- İlan sayfasında bir kontrol listesi var. Listelerde "Hazır / N sorun" rozeti ve "Sorunlular / Uyarılı" filtresi var.
- **Kritik sorunlar gönderimi engeller.** Bu sorunlardan biri olan ilan Etsy'ye gönderilmez:
  - görsel yok;
  - başlık, açıklama ya da fiyat eksik;
  - kategori, kargo profili ya da iade politikası eksik;
  - hatalı etiket.
- **Uyarılar gönderimi engellemez.** Örnekler: 13'ten az etiket, 5'ten az görsel, kısa başlık.

## Kopyalama ve etiket kütüphanesi

- **Profili kopyala:** Boş mockup bağlantıları her zaman kopyalanır (dosya kopyalanmaz, kütüphane ortaktır); istersen sabit medya Drive dosyalarıyla birlikte kopyalanır.
- **İlanı kopyala:** Başka bir profile ya da SKU'ya kopyalanır ve yeni bir yerel taslak olur.
- **Etiket kütüphanesi:** Her bölümün ve her profilin kendi etiket seti var. Yeni taslaklarda bu setler birleştirilir ve 13 etikete kırpılır. Mevcut ilanlara "Kütüphaneden etiket ekle" ya da Toplu Değişiklik menüsüyle eklenir.

## Arama ve Günlük

- **Ctrl+K:** SKU, ilan, bölüm, profil ve sayfa arar.
- **Günlük (`/gunluk`):** Silme, Etsy gönderimi, senkron, toplu değişiklik, yükleme, kopyalama, yedek ve ayar olaylarını 90 gün tutar.

## Satışlar (`/satislar`)

- Etsy siparişlerini yalnızca okur.
- **Senkron:**
  - İlk senkronu "Satışları senkron et" düğmesiyle yapman gerekir; son 365 günü çeker.
  - Sonrasında her gece kendiliğinden güncellenir.
- **Ciro ve kâr grafiği:** Etsy ücretleri ve profil maliyetleriyle tahmini kârı gösterir.
- **En çok satanlar:** SKU, tasarım, bölüm, profil, renk ve beden kırılımlarıyla; ayrıca 3. varyasyon dahil herhangi bir varyasyon adına göre (ör. Style).
- **Sipariş listesi:** Baskı için açık siparişler. "Basıldı" işareti yalnızca uygulamada tutulur.
- **Satmayanlar:** Seçtiğin süre boyunca hiç satmayan ilanlar.
- **Gizlilik:** Alıcının adı ve adresi saklanmaz, yalnızca ülkesi tutulur.

## Yedek

- **İndirme:** /admin → **Yedeği indir (JSON)** tüm veriyi indirir. Dosya şifresizdir, kimseyle paylaşma.
- **Haftalık otomatik yedek:**
  - Her pazartesi 07:00'de (Türkiye saati) Drive'daki "Yedekler" klasörüne şifreli bir yedek atılır; son 8 yedek tutulur.
  - Şifre `SESSION_SECRET`'tan türetilir. Yedeği açmak için `scripts/decrypt-backup.mjs` kullanılır.

## Bilinen eksikler

- Boş mockup yüklendikten sonra "Otomatik bul" kendiliğinden açılmıyor; düğmeye basman gerekiyor.
- Çok tasarımlı ilanlarda "Design" açılır listesinin Etsy'de kabul edilip edilmediği henüz doğrulanmadı (reddedilirse metin sorusuna geçilir).
- Geri yüklenen tasarım SKU'nun sonuna eklenir, eski sırasına dönmez.
- Satışlar panelinde renk, beden ve tasarım eşleşmesi gerçek siparişlerle henüz doğrulanmadı.
- Yapay zekâ ile başlık ve etiket üretimi sonraki aşamada.
