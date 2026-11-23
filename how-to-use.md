# Nasıl kullanılır

Bu rehber, tasarım dosyasından Etsy'deki taslak ilana ve oradan satış takibine kadar olan yolu adım adım anlatır. Her özelliğin ne yaptığı için bkz. [features.md](features.md); kurulum ve ortam değişkenleri için [README.md](README.md).

Canlı site: `https://jvs-etsy-tool.vercel.app`. Giriş tek şifrelidir (`APP_PASSWORD`). Üst çubuktaki **TR / EN / DE** düğmesiyle dili, tema düğmesiyle açık/koyu modu değiştirebilirsin.

Sol kenar çubuğu: **Ana sayfa**, **Yeni ürün**, **İlanlar**; **Katalog** (Bölümler, Profiller, Boş mockuplar, Mockup üret); **Satışlar** (Satışlar, Baskı merkezi, Stok, Performans); **Sistem** (Sağlık ve senkron, Silinenler, Günlük, Ayarlar). **Ctrl+K** ile her şeyi arayabilirsin.

---

## 0. İlk kurulum (bir kez)

1. **Ayarlar → Etsy Bağlantısı → Etsy'ye Bağlan.** Etsy'de izinleri onayla. Mağaza adın görünmeli; **Bağlantıyı Test Et** ile doğrula.
2. **Ayarlar → Varsayılan Listeleme Ayarları.** Kategori, kargo profili, iade politikası ve hazırlık süresini seçip kaydet. Profilde boş bırakılan alanlar bunları kullanır.
3. **Ayarlar → Etsy Ücretleri.** Oranları kontrol et; kâr hesabı bunlarla yapılır.
4. **Ayarlar → Google Drive → Google ile Bağlan.**
   - Drive'da **Etsy Tasarımları** klasörü oluşur.
   - Başka bir klasör kullanmak istersen **Ana klasörü seç**. Bu, Picker anahtarlarının Vercel'de tanımlı olmasını gerektirir (aşağıya bak).
5. *(İsteğe bağlı)* **Ayarlar → Senkron ve İçe Aktarma → İlanları İçe Aktar** ile mağazadaki mevcut ilanları getir. Bunlar **salt okunur** gelir; uygulama onlara Etsy'de dokunmaz.
6. Vercel'de `CRON_SECRET` (en az 16 karakter) tanımlı olsun: gece kontrolleri, çöp temizliği, satış ve performans kaydı bu sayede çalışır. Eksikse Ana sayfa'da uyarı görürsün.

### Google Picker anahtarları (Vercel)

"Ana klasörü seç" ve "Drive'dan ekle" düğmeleri için Vercel → Project → Settings → Environment Variables bölümüne şu iki değişkeni ekle ve **yeniden deploy et**. Adlarında `NEXT_PUBLIC_` öneki **olmamalı**; önek olursa anahtar sitenin herkese açık dosyalarına gömülür:

- `GOOGLE_PICKER_API_KEY`
- `GOOGLE_CLOUD_PROJECT_NUMBER`

Anahtarın nasıl oluşturulacağı README'de ("Google Picker") ve Ayarlar → Google Drive kartında yazıyor. Bu değişkenler yoksa **Ana klasörü seç** kapalı görünür; **Drive'dan ekle** düğmeleri ise basınca uyarı verir.

---

## 1. Ana sayfa: Yapılacaklar

Her gün **Ana sayfa**'dan başla. Liste, dikkat etmen gerekenleri öncelik sırasıyla gösterir (basılmayı bekleyen siparişler, düşük stok, hatalı ya da gönderilmemiş ilanlar, eksik mockup'lar, bağlantı ve senkron sorunları, düşük SEO). Her satır sorunun çözüldüğü sayfaya götürür. Üstte **Son 30 gün** özeti (sipariş, ciro, tahmini net kâr) durur.

## 2. Bölüm oluştur

**Katalog → Bölümler → Yeni Bölüm.** Ad en fazla 24 karakter olabilir; kod (ör. `HAL`) addan otomatik önerilir.

- Drive'da bölüm klasörü oluşur.
- Etsy'de karşılığı yoksa, bölümün ilk ilanı gönderilirken Etsy'de otomatik oluşturulur.
- Etsy'de zaten bölümlerin varsa önce **Sistem → Sağlık ve senkron → Bölümler ↔ Etsy** kontrolünü çalıştır. Böylece aynı bölüm iki kez açılmaz.
- Bölüme ait **etiket kütüphanesi**ni bölüm sayfasından doldurabilirsin; yeni taslaklar bu etiketleri kullanır.

> Kod, bölümde ilk SKU oluşana kadar değiştirilebilir.

## 3. Profil oluştur (ürün tipi başına bir kez)

**Katalog → Profiller → Yeni Profil.** Düzenleyici dört adımdır; sağdaki hazırlık paneli eksikleri canlı gösterir.

1. **Ürün:**
   - Başlık eki, ör. `Comfort Colors T-Shirt`. İlan başlığı = tasarım adı + ek.
   - İngilizce açıklama. Kodlar kullanabilirsin, ör.:
     ```
     {title}

     Available colors: {colors}
     Sizes: {sizes}
     Starting at {min_price}.
     ```
     Kodlar Etsy'ye gönderim anında doldurulur; önizlemede sonucu görürsün.
2. **Varyasyon ve fiyat:**
   - "Varyasyon ekle" ile Size, Color, Style gibi en fazla 3 varyasyon ekle; değerler düz bir listedir (virgülle hızlı ekle, sırala, sil).
   - Renk olan varyasyonu "Bu bir renk varyasyonu" ile işaretle ve her rengi açık ya da koyu yap. Uyumsuz tasarım/renk eşleşmeleri ilanlara girmez.
   - **Fiyat neye göre değişsin:** kipi seç (değişmez / bir varyasyona göre / tüm kombinasyonlar), sonra **fiyat tablosunu** doldur. Satır ve sütun başlıklarına yazdığın fiyat kapsamındaki tüm hücrelere uygulanır; var olmayan kombinasyonları anahtarla **kapat**. Maliyetleri de gir; net kâr ve marj hücrelerde görünür.
3. **Etsy ayarları:** kategori ve özellikleri, kişiselleştirme (çok tasarımlı SKU'lar için "Design" seçimi otomatik eklenir; Etsy reddederse "Design number" metin sorusu kullanılır). Boş bırakılanlar Ayarlar'daki varsayılanı kullanır. Burada ayrıca **Almanca çeviri şablonlarını** (başlık eki, açıklama, etiketler) tanımlayabilirsin.
4. **Mockup ve medya:**
   - Sabit fotoğraf ve videoları ekle.
   - Boş mockup'ları **Katalog → Boş mockuplar** sayfasından yükle (Renk, Tişört türü, Cinsiyet, Tasarım yeri, Görünüm, Açıklama); profilde her renge mockup bağla: **Otomatik eşleştir** adı renkle aynı olanları bağlar (önce önizleme), **Ekle** süzgeçli seçiciden elle bağlar, oklarla sırayı değiştirirsin. Bağlantı kartındaki **yıldız (Ana görsel)** o mockup'ı bu profilde (renk başına bir tane) ilanın ilk görseli yapar. Tişört türü dolu bir mockup yalnızca bedenleri o türle başlayan profillerde kullanılır (örn. "Long Sleeve / M"); türü boş mockup her yerde kullanılır. Eksik renkler uyarı rozetiyle görünür.
   - Her boş mockup'ta **baskı kutusunu** ayarla: **Otomatik bul** ile göğüs bölgesi önerisini al, sürükleyerek düzelt; eğikse **döndür**, perspektif varsa **4 köşe** moduna geç; **gölge** ve **kırışıklık** kaydırıcılarını canlı önizlemede ayarla (varsayılan 0,6 ve 0,35); arka veya kol baskısı için ayrı kutular ekle.
   - Drive'a elle koyduğun dosyalar için **Drive'dan ekle** düğmesini kullan.
5. **Kaydet** (önce kaydetmeden medya eklenemez). Profili daha sonra değiştirip kaydedersen, bağlı ilanlara neyin değişeceği önizlenir; onaylarsan ilanlar güncellenir.

## 4. Yeni ürün sihirbazı

**Yeni ürün** düğmesi (kenar çubuğunda ya da İlanlar başlığında) dört adımlık akışı açar. Adım adreste saklanır; sayfayı yenilesen ya da bağlantıyı paylaşsan kaldığın yerden devam edersin.

### 1. Yükle

1. Dosyaları ya da bütün bir klasörü sürükle (veya **Klasör seç**).
2. Dosya adı kuralları:
   - `kedi.png`, `kedi_back.png`, `kedi_sleeve.png` → tek tasarım (ön + arka + kol). Türkçe ekler de geçer: `ön`, `arka`, `kol`.
   - Ön dosyalarının her biri varsayılan olarak ayrı bir SKU olur.
   - **Her alt klasör ayrı SKU** açıksa bir klasördeki tüm tasarımlar tek SKU'da toplanır (Etsy'de "design 1..N"). 30'dan fazlası otomatik bölünür.
3. **Bölüm** ve **varsayılan mürekkep tonunu** seç:
   - *Koyu tişört için:* açık mürekkep. *Açık tişört için:* koyu mürekkep. *Her ikisi.*
   - Uygulamanın önerisi farklıysa uyarı görürsün; tişört önizlemesine bakıp karar ver.
4. Kontrol uyarılarına bak: düşük çözünürlük, kırpılan şeffaf kenar, daha önce yüklenmiş kopya. Gerekirse grupları birleştir, ayır ya da sırala.
5. **Yükle.** Sayfayı yükleme bitene kadar kapatma. Başarısız dosyalarda **Tekrar dene**. Bitince **Devam: Mockup**'a bas.

Yükleme sonrası düzeltmeler SKU sayfasında yapılır (**Bölümler → bölüm → SKU kartı**): dosya değiştirme, arka/kol ekleme, sıralama, not, başka bölüme taşıma.

### 2. Mockup

SKU'lar seçili gelir; profiller akıllıca önerilir (o bölümde son kullanılanlar). Özet kartı kaç taslak oluşacağını ve neyin atlanacağını (zaten var olanlar, renk uyumsuzları) gösterir.

- **Üret ve Drive'a yükle:** tek düğmeyle mockup'ları çizer, görselleri kurallara göre seçer, Drive'a yükler ve taslak ilanları oluşturur. Bağlantı koparsa **Kaldığı yerden devam et**.
- **Ayrıntılı seçim:** tüm görseller tek ızgarada görünür; her ilana girecek görselleri sen seç ve sırala, beğenmediğini **Tekrar çiz**. Üstteki Tişört türü / Cinsiyet / Görünüm / Tasarım yeri süzgeçleri yalnızca görünenlere uygulanır. Görselsiz taslak da seçebilirsin.

Bu aşamada henüz Etsy'ye hiçbir şey gitmez. Mevcut SKU'lar için aynı akışı **Katalog → Mockup üret** sayfasından da çalıştırabilirsin.

### 3. Metin

Yeni taslakların başlık, etiket ve açıklama önizlemesi tabloda. Başlıkları ve etiketleri satır içinde düzenle; **toplu başlık kalıbı** (`{sku}`, `{section}`, `{colors}` ...) ve **Kütüphaneden etiket ekle** ile hızlan. Etiketler 13 ile sınırlıdır; metinler profil şablonundan ve etiket kütüphanesinden gelir (yapay zekâ yok).

### 4. İncele ve gönder

İlan başına **yayına hazırlık** özetine bak. **Deneme** hiçbir şey göndermeden Etsy'ye gidecek isteği gösterir. Hazır olunca **Etsy'ye taslak olarak gönder**; kritik sorunlu ilanlar gönderilmez. Sonunda İlanlar'da bu ilanlara bağlantı çıkar.

## 5. İlanlar: kontrol et ve Etsy'ye gönder

**İlanlar** sayfasında **Liste** ya da **Tablo** görünümünü seç.

**Tek ilan:**

1. İlana tıkla. Başlık, açıklama, fiyat tablosu ve görsellere son kez bak. **Yayına hazırlık** ve **SEO** sekmelerindeki önerileri uygula.
2. **Çeviriler** sekmesinde Almanca çeviriyi kontrol et (profilde şablon tanımlıysa otomatik gelir; Etsy'ye yalnızca Almanca çeviri gönderilir, Etsy Türkçeyi desteklemez).
3. **Deneme: Etsy'ye ne gidecek?** Gönderilecek her şeyi gösterir; hiçbir şey göndermez.
4. **Kaydet ve Etsy'ye Gönder.** Etsy'de **taslak** oluşur.

**Toplu (Tablo görünümü):**

1. Satırları seç, gerekirse **Toplu Değişiklik** uygula (fiyat, adet, etiket, kategori, durum, kargo, iade) ve **Kaydet**. Excel'den kopyala-yapıştır ya da `.xlsx` / `.csv` içe aktarma ("…" menüsü) da kullanılabilir.
2. **Seçilenleri Etsy'ye Gönder.** Hata alanlar için **Hatalıları tekrar dene**.

Son olarak Etsy panelinde taslakları kontrol et ve **yayına al**. Uygulama ilanları kendisi yayınlamaz.

> Gönderilmiş bir ilanı uygulamada değiştirirsen ilan "değişti" olarak işaretlenir. Tekrar gönderince Etsy'deki aynı taslak/ilan güncellenir. Profile bağlı ilanı elle değiştirirsen profilden kopar; ilan sayfasındaki **Profil kilitleri** sekmesinden **Profile geri bağla** ile yeniden bağlarsın.

**Ads takibi:** ilan sayfasındaki **Etsy Ads** sekmesinden anahtarı aç ve bağlantıdan Etsy Ads sayfasına git; reklamı Etsy'de sen aç. Anahtar yalnızca takip içindir. Listede **Ads** filtresiyle reklamdakileri görürsün.

---

## 6. Satışlar, baskı ve stok

1. **Satışlar:** ilk kez **Satışları senkron et**'e bas (son 365 gün); sonra her gece kendiliğinden güncellenir. **Ciro ve kâr**, **En çok satanlar**, **Sipariş listesi** ve **Satmayanlar** görünümleri arasında geç.
2. **Baskı merkezi:** basılmayı bekleyen kalemleri tarih/bölüm/boş ürün süzgeçleriyle gör. Kalemleri seçip **baskı dosyaları ZIP**'ini indir, **yazdırılabilir baskı listesi**ni aç. Kalemi bastıkça **Basıldı** işaretle: işaret yalnızca uygulamada tutulur, Etsy'ye gitmez; eşleşen boş ürün stoğundan da düşer (işareti kaldırırsan geri eklenir).
3. **Stok:**
   - **Boş ürün ekle** (ör. Comfort Colors 1717) ve renk × beden adetlerini ve uyarı eşiğini gir.
   - **Profil eşleştirme** sekmesinde profilin renk/beden değerlerini boş ürüne bağla; "Basıldı"da hangi stoktan düşeceğini bu kurallar belirler. Eşleşmeyen kalemler Baskı merkezi'nde uyarı gösterir.
   - **Eksikler** sekmesi eşik altındakileri ve bekleyen siparişlerin gerektirdiğini gösterir; **tedarikçi Excel'i** indirip siparişe çevirirsin.
4. **Performans:** her gece kaydedilen görüntülenme ve favori sayaçlarına göre son 7/30 gün, dönüşüm ve uyarı bayrakları ("çok görülüyor, satmıyor", "az görülüyor"). Düşük SEO puanlı ya da dönüşümü zayıf ilanları buradan bulup ilan sayfasında düzelt.

---

## 7. Sistem: senkron, silinenler, günlük

### Senkron: ne zaman, hangisi?

**Sistem → Sağlık ve senkron** tüm kontrolleri tek sayfada toplar. Her kontrol önce ne değişeceğini gösterir; sen onayladıkların uygulanır. Etsy ve Drive her gece de **yalnızca okunarak** kontrol edilir (gece kontrolü); bulunan sorunlar Ana sayfa'da görünür.

| Durum | Ne yapmalı |
| --- | --- |
| Etsy panelinde ilan sildin, yayınladın ya da düzenledin | **İlanlar → … menüsü → Tüm listeleri senkron et** |
| Etsy'de bölüm ekledin ya da yeniden adlandırdın | **Bölümler ↔ Etsy** kontrolü |
| Drive'da klasör ya da dosya adını elle değiştirdin, sildin ya da çöpe attın | İlgili Drive kontrolü (klasörler / tasarım dosyaları / boş mockuplar / sabit medya / üretilen mockuplar) |
| Etsy'de kargo profili veya iade politikası değişti | **Etsy kargo / iade / hazırlık** kontrolü |
| Genel temizlik | **Hepsini kontrol et** |

Drive'da artık olmayan dosyaların kayıtları "Veritabanından silinecek" olarak işaretli gelir; uygulayınca veritabanından silinir. Drive'da ve Etsy'de hiçbir şey silinmez. Emin olmadığın maddelerin işaretini kaldır.

### Silinenler

Sildiğin her şey **Silinenler**'de 30 gün durur ve oradan geri yüklenir. Bölüm silerken adını, 10'dan fazla öğe silerken `SIL` yazman istenir.

### Günlük

**Günlük** (90 gün) neyin ne zaman yapıldığını gösterir: silme, Etsy gönderimi, senkron, toplu işlem, yükleme, kopyalama, yedek. Kategori ve metinle süz.

### Yedek

`/admin` → **Yedeği indir (JSON)** ile elle indirebilirsin; ayrıca her pazartesi Drive'daki "Yedekler" klasörüne şifreli otomatik yedek atılır (son 8 tutulur, `scripts/decrypt-backup.mjs` ile açılır).

---

## Sık karşılaşılanlar

- **"Drive'da bulunamadı":** dosya elle silinmiş ya da taşınmış olabilir. İlgili Drive kontrolünü çalıştır: kayıt silinir. Dosyayı tutmak istiyorsan önce **Drive'dan ekle** ile yeniden seç.
- **"Uyumlu boş mockup bulunamadı":** profilde, SKU'nun mürekkep tonuna uyan renkte boş mockup yok. Örneğin açık mürekkepli tasarım için koyu tişört mockup'ı gerekir.
- **"Long Sleeve mockup'ı bu profilde Long Sleeve bedeni olmadığı için atlandı":** türü profilin bedenleriyle uyuşmayan mockup atlanmıştır (kural Ayarlar → Boş mockup seçenekleri'nde yazılıdır).
- **Etsy'de renk görselleri:** renk varyasyonlu ilan gönderilince her rengin ilk mockup görseli o rengin varyasyon görseli olur; deneme planında görürsün. Başarısız olursa gönderim yine tamamlanır, günlükte uyarı çıkar.
- **"Bu profilde yüklenmiş boş mockup yok":** önce **Boş mockuplar** sayfasından boş mockup yükleyip profile bağla.
- **Stok düşmüyor / "Eşleşmedi":** profilde o renk/beden için stok eşleştirme kuralı yok; **Stok → Profil eşleştirme**'den ekle.
- **İlan profil değişikliğini almıyor:** ilan elle düzenlendiği için profilden kopmuştur; **Profil kilitleri** sekmesinde **Profile geri bağla**'ya bas.
- **İçe aktarılan ilan düzenlenemiyor:** bu kasıtlı. Mağazadan gelen ilanlar salt okunurdur.
- **Çeviri Etsy'ye gitmiyor:** Etsy yalnızca Almanca çeviriyi destekler (Türkçe desteklenmez) ve çeviri yalnızca uygulamanın kendi ilanları için gönderilir.
- **Gece kontrolü / satış / performans çalışmıyor:** Vercel'de `CRON_SECRET` tanımlı mı bak (Ana sayfa'da ve Sağlık ve senkron'da uyarı çıkar).
- **"Google Picker ayarlı değil" uyarısı / Ana klasörü seç gri:** Vercel'e `GOOGLE_PICKER_API_KEY` ve `GOOGLE_CLOUD_PROJECT_NUMBER` eklenmemiş ya da eklendikten sonra yeniden deploy edilmemiş.
