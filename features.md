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

## Listelemeler (`/listings`)

- Tüm ilanlar: durum, kaynak (uygulama / içe aktarılan), bölüm ve Ads filtreleri.
- **Tüm listeleri senkron et:** Etsy'den ilanları okur. Yeni içe aktarılanları ekler, içe aktarılanları günceller, uygulama ilanlarının yalnızca durumunu yeniler. Etsy'de artık bulunmayanları işaretler. **Etsy'ye hiçbir şey yazmaz.**
- **İlan detayı (`/listings/[id]`):**
  - Başlık, açıklama, etiketler, malzemeler, kategori ve kategori özellikleri, kargo, iade, hazırlık süresi.
  - Varyasyonlar (Size × Color, en fazla 400 kombinasyon) ve **birleşik fiyat tablosu**.
  - Görseller ve video sırası, kişiselleştirme.
  - **Ads anahtarı:** ilanın Etsy Ads'te olup olmadığını yerelde takip eder ve Etsy Ads sayfasına bağlantı verir. Etsy'nin Ads API'si olmadığı için Etsy'deki ayarı sen değiştirirsin.
  - **Deneme: Etsy'ye ne gidecek?** Hiçbir şey göndermeden Etsy'ye gidecek isteğin tamamını gösterir.
  - **Kaydet ve Etsy'ye Gönder:** ilk gönderimde Etsy'de yeni taslak oluşturur, sonrakilerde aynı taslağı günceller.
  - Profile bağlı ilan, profil değişince güncellenir. İlanda elle değişiklik yapınca ilan profilden kopar; **Profile geri bağla** ile yeniden bağlanır.

## Toplu Düzenle (`/bulk`)

- Excel benzeri tablo: hücre düzenleme, klavyeyle gezinme, Excel'den kopyala-yapıştır.
- `.xlsx` / `.csv` içe aktarma (şablon indirilebilir) ve Excel'e dışa aktarma.
- **Toplu Değişiklik:** fiyat (sabit / yüzde / tutar, .99 yuvarlama), adet, etiket, kategori, durum, kargo, iade.
- **Seçilenleri Etsy'ye Gönder:** aynı anda 2 ilan gönderilir. İptal edilebilir; hatalılar **Hatalıları tekrar dene** ile yeniden gönderilir.
- **Sütunlar** menüsüyle sütun gizleme/gösterme.

## Profiller (`/profiles`)

Profil, bir ürün tipinin (ör. Comfort Colors tişört) ilan şablonudur. Profil adı ilanlarda hiçbir zaman görünmez.

- **Temel bilgiler:** başlık eki, İngilizce açıklama şablonu, adet, not, aktif/pasif.
- **Şablon kodları:** Başlık ve açıklamada kullanılabilir. Etsy'ye gönderim anında canlı olarak doldurulur; şablon ilanda olduğu gibi kalır, önizlemede doldurulmuş hâli görünür.
  - Kodlar: `{title}` `{sku}` `{design}` `{section}` `{designs}` `{colors}` `{sizes}` `{price}` `{min_price}`.
  - Açıklama sınırı 13.000 karakterdir.
- **Bedenler ve renkler:**
  - Renkler *açık* ya da *koyu* olarak işaretlenir.
  - Açık mürekkepli tasarımlar yalnızca koyu kıyafetlere, koyu mürekkepliler yalnızca açık kıyafetlere gider.
  - Beden grupları, beden adındaki " / " işaretinden önceki metinden çıkar (ör. `Short Sleeve / M` → grup `Short Sleeve`). Etsy'ye yine ayrı ayrı gider.
- **Fiyat neye göre değişsin** (Etsy'deki gibi): *Değişmez*, *Bedene göre*, *Renge göre*, *Beden ve renge göre*. Maliyet de aynı kipi izler.
- **Birleşik fiyat tablosu:**
  - Her beden × renk hücresine fiyat girilebilir, ayrıca her kombinasyon açılıp kapatılabilir (Etsy'de olmayan kombinasyonlar kapatılır).
  - Grup, satır ve sütun başlıkları altındaki tüm hücrelere toplu fiyat yazar.
  - Öncelik sırası: hücre > beden > grup > renk > baz fiyat.
  - Kip değişince kullanılmayan fiyatlar silinmez, saklanır.
- **Maliyet ve kâr:** Etsy ücretleri düşülmüş net kâr ve marj. Ücret oranları Ayarlar'dan değiştirilir.
- **Etsy ayarları:** kategori ve kategori özellikleri, kargo profili, iade politikası, hazırlık süresi, üretim ortakları, who/when made, malzemeler. Boş kalanlar için Ayarlar'daki varsayılanlar kullanılır.
- **Kişiselleştirme:** çok tasarımlı SKU'larda alıcı tasarımı seçer. Etsy açılır listeyi reddederse otomatik olarak İngilizce tek metin sorusuna geçilir: "Design number" / "Enter the design number (1-N)".
- **Medya:**
  - Tüm ilanlara eklenen sabit fotoğraf ve video.
  - **Boş mockup'lar:** her biri bir renge bağlıdır ve ön/arka/kol için birden çok baskı kutusu taşıyabilir.
- **Baskı kutusu düzenleyicisi:**
  - Taşıma, boyutlandırma, **döndürme** (tutamaç veya derece girişi) ve **4 köşe perspektif** modu.
  - Kutu başına **gölge** ve **kırışıklık** kaydırıcıları: kumaşın ışığı ve kıvrımları tasarıma da geçer.
  - Örnek tasarımla **canlı önizleme**.
  - **Otomatik bul:** fotoğraftaki tişörtü bulup göğüs bölgesi için bir kutu önerir. Onaylayabilir ya da düzeltebilirsin.
- **Değişiklikleri ilanlara yay:** profil kaydedilince bağlı ilanlara neyin değişeceği önizlenir.
- **İçe/dışa aktarma** (`.xlsx`). Not: yeni fiyat kipi, grup/renk fiyatları ve açık/kapalı kombinasyonlar dosyaya henüz taşınmıyor.

## Bölümler (`/bolumler`)

- **Bölüm,** Etsy'deki shop section'dır. Her bölümün 2–6 harflik bir kodu vardır (ör. Halloween → `HAL`).
- **SKU** kodu `HAL-0001` biçimindedir. Numaralar asla yeniden kullanılmaz. Bir SKU 1..N tasarım içerir; her tasarımın bir ön dosyası ve isteğe bağlı arka/kol dosyası olur.
- **Drive düzeni:** `<ana klasör> / <Bölüm> / <SKU> / CHR-0001 - 1.png`, `... - 1 - arka.png`, `... - 1 - kol.png`.
- **Bölüm sayfası:** SKU kartları, mürekkep filtresi ve arama.
- **SKU sayfası** (`/bolumler/[id]/sku/[skuId]`):
  - Tasarımları yeniden sıralama (Drive dosyaları da yeniden adlandırılır).
  - Tasarım ekleme ve silme (silinen dosyalar çöpe gider), mürekkep tonu.
  - Dosyayı **Değiştir:** kalite ve kopya kontrolleriyle.
  - Arka/kol dosyası ekleme ya da kaldırma, notlar.
  - **Başka bölüme taşı:** SKU yeni bölümde yeni numara alır. Drive klasörü ve dosya adları güncellenir; bağlı ilanların bölümü değişir, Etsy'de olanlar "değişti" olarak işaretlenir. Önce önizleme gösterilir.
- Yeni bölümler, ilk ilanları gönderildiğinde Etsy'de otomatik oluşturulur.

## Tasarım Yükle (`/tasarim-yukle`)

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
| Boş mockuplar | Profillerin boş mockup dosyalarını Drive'la karşılaştırır |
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

## Bilinen eksikler

- Profil içe/dışa aktarma yeni fiyat ayarlarını taşımıyor.
- Toplu Düzenle tablosunda Ads sütunu yok.
- Boş mockup yüklendikten sonra "Otomatik bul" kendiliğinden açılmıyor; düğmeye basman gerekiyor.
- SKU taşınınca ilanın Etsy SKU alanı (ör. `CHR-0005-CC1`) ve üretilmiş mockup dosya adları eski kodla kalıyor.
- Dosya adının sonundaki tek harf `s` kol olarak algılanır (`tasarim_s.png`).
- Çok tasarımlı ilanlarda "Design" açılır listesinin Etsy'de kabul edilip edilmediği henüz doğrulanmadı (reddedilirse metin sorusuna geçilir).
- Yapay zekâ ile başlık ve etiket üretimi sonraki aşamada.
