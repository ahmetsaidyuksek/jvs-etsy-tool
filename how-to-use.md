# Nasıl kullanılır

Bu rehber, tasarım dosyasından Etsy'deki taslak ilana kadar olan yolu adım adım anlatır. Her özelliğin ne yaptığı için bkz. [features.md](features.md); kurulum ve ortam değişkenleri için [README.md](README.md).

Canlı site: `https://jvs-etsy-tool.vercel.app`. Giriş tek şifrelidir (`APP_PASSWORD`).

---

## 0. İlk kurulum (bir kez)

1. **Ayarlar → Etsy Bağlantısı → Etsy'ye Bağlan.** Etsy'de izinleri onayla. Mağaza adın görünmeli; **Bağlantıyı Test Et** ile doğrula.
2. **Ayarlar → Varsayılan Listeleme Ayarları.** Kategori, kargo profili, iade politikası ve hazırlık süresini seçip kaydet. Profilde boş bırakılan alanlar bunları kullanır.
3. **Ayarlar → Etsy Ücretleri.** Oranları kontrol et; kâr hesabı bunlarla yapılır.
4. **Ayarlar → Google Drive → Google ile Bağlan.**
   - Drive'da **Etsy Tasarımları** klasörü oluşur.
   - Başka bir klasör kullanmak istersen **Ana klasörü seç**. Bu, Picker anahtarlarının Vercel'de tanımlı olmasını gerektirir (aşağıya bak).
5. *(İsteğe bağlı)* **Etsy'den İçe Aktar** ile mağazadaki mevcut ilanları getir. Bunlar **salt okunur** gelir; uygulama onlara Etsy'de dokunmaz.

### Google Picker anahtarları (Vercel)

"Ana klasörü seç" ve "Drive'dan ekle" düğmeleri için Vercel → Project → Settings → Environment Variables bölümüne şu iki değişkeni ekle ve **yeniden deploy et**. Adlarında `NEXT_PUBLIC_` öneki **olmamalı**; önek olursa anahtar sitenin herkese açık dosyalarına gömülür:

- `GOOGLE_PICKER_API_KEY`
- `GOOGLE_CLOUD_PROJECT_NUMBER`

Anahtarın nasıl oluşturulacağı README'de ("Google Picker") ve Ayarlar → Drive kartında yazıyor. Bu değişkenler yoksa **Ana klasörü seç** kapalı görünür; **Drive'dan ekle** düğmeleri ise basınca uyarı verir.

---

## 1. Bölüm oluştur

**Bölümler → Yeni Bölüm.** Ad en fazla 24 karakter olabilir; kod (ör. `HAL`) addan otomatik önerilir.

- Drive'da bölüm klasörü oluşur.
- Etsy'de karşılığı yoksa, bölümün ilk ilanı gönderilirken Etsy'de otomatik oluşturulur.
- Etsy'de zaten bölümlerin varsa önce **Bölümler ↔ Etsy** senkronunu çalıştır. Böylece aynı bölüm iki kez açılmaz.

> Kod, bölümde ilk SKU oluşana kadar değiştirilebilir.

## 2. Tasarımları yükle

**Tasarım Yükle** sayfasında:

1. Dosyaları ya da bütün bir klasörü sürükle (veya **Klasör seç**).
2. Dosya adı kuralları:
   - `kedi.png`, `kedi_back.png`, `kedi_sleeve.png` → tek tasarım (ön + arka + kol). Türkçe ekler de geçer: `ön`, `arka`, `kol`.
   - Ön dosyalarının her biri varsayılan olarak ayrı bir SKU olur.
   - **Her alt klasör ayrı SKU** açıksa bir klasördeki tüm tasarımlar tek SKU'da toplanır (Etsy'de "design 1..N" olarak). 30'dan fazlası otomatik bölünür.
3. Üstten **Bölüm** ve **varsayılan mürekkep tonu**nu seç:
   - *Koyu tişört için:* açık mürekkep.
   - *Açık tişört için:* koyu mürekkep.
   - *Her ikisi.*
   - Uygulamanın önerisi farklıysa uyarı görürsün; tişört önizlemesine bakıp karar ver.
4. Kontrol uyarılarına bak: düşük çözünürlük, kırpılan şeffaf kenar, daha önce yüklenmiş kopya. Gerekirse grupları birleştir, ayır ya da sırala.
5. **Yükle.** Sayfayı yükleme bitene kadar kapatma. Başarısız dosyalarda **Tekrar dene**.
6. Bitince **Bu SKU'lar için mockup üret**'e bas (4. adım). Önce bir profilin yoksa 3. adıma geç.

Yükleme sonrası düzeltmeler SKU sayfasında yapılır (**Bölümler → bölüm → SKU kartı**): dosya değiştirme, arka/kol ekleme, sıralama, not, başka bölüme taşıma.

## 3. Profil oluştur (ürün tipi başına bir kez)

**Profiller → Yeni Profil.**

1. **Temel bilgiler:**
   - Başlık eki, ör. `Comfort Colors T-Shirt`. İlan başlığı = tasarım adı + ek.
   - İngilizce açıklama. Kodlar kullanabilirsin, ör.:
     ```
     {title}

     Available colors: {colors}
     Sizes: {sizes}
     Starting at {min_price}.
     ```
     Kodlar Etsy'ye gönderim anında doldurulur; önizlemede sonucu görürsün.
2. **Varyasyonlar (en fazla 3):** "Varyasyon ekle" ile Size, Color, Style gibi varyasyonlar ekle; her panelde değerleri yaz.
   - Değerler düz bir listedir (virgülle hızlı ekle, yeniden adlandır, sırala, sil); Etsy'ye bu sırayla ve yazdığın gibi gider.
3. **Renk varyasyonu:** renk olan varyasyonu "Bu bir renk varyasyonu" ile işaretle ve her rengi açık ya da koyu yap. Uyumsuz tasarım/renk eşleşmeleri ilanlara girmez.
4. **Fiyat neye göre değişsin:** kipi seç (değişmez / bir varyasyona göre / tüm kombinasyonlar), sonra **fiyat tablosu**nu doldur (3. varyasyon varsa sekmelerle):
   - Satır ve sütun başlıklarına yazdığın fiyat kapsamındaki tüm hücrelere uygulanır.
   - Tek bir hücreyi ayrıca değiştirebilirsin.
   - Var olmayan kombinasyonları (ör. bir renkte olmayan beden) anahtarla **kapat**.
   - Maliyetleri de gir; net kâr ve marj hücrelerde görünür.
5. **Etsy ayarları:** kategori ve özellikleri. Boş bırakılanlar Ayarlar'daki varsayılanı kullanır.
6. **Kişiselleştirme:** çok tasarımlı SKU'lar için "Design" seçimi otomatik eklenir. Etsy reddederse "Design number" metin sorusu kullanılır.
7. **Kaydet** (önce kaydetmeden medya eklenemez).
8. **Medya:**
   - Sabit fotoğraf ve videoları ekle.
   - Boş mockup'ları **Boş Mockuplar** sayfasından yükle (Renk, Tişört türü, Cinsiyet, Tasarım yeri, Görünüm, Açıklama); profilin **Boş mockup eşleştirme** sekmesinde her renge mockup bağla: **Otomatik eşleştir** adı renkle aynı olanları bağlar (önce önizleme gösterir), **Ekle** süzgeçli seçiciden elle bağlar (adı farklıysa elle eşleştirme olarak saklanır), oklarla sırayı değiştirirsin. Eksik renkler sekmede uyarı rozetiyle ve Mockup sayfasında gösterilir. Bağlantı kartındaki **yıldız (Ana görsel)** o mockup'ı bu profilde (renk başına bir tane) ilanın ilk görseli yapar. Tişört türü dolu bir mockup yalnızca bedenleri o türle başlayan profillerde kullanılır (örn. "Long Sleeve / M"); türü boş mockup her yerde kullanılır. Profil sayfasındaki **Bağlı ilanlar** artık ayrı bir sekmedir. Renkler o sayfanın **Renkler** sekmesinde yönetilir; seçenek listeleri Ayarlar'daki **Boş mockup seçenekleri** kartındadır.
   - Her boş mockup'ta (Boş Mockuplar sayfasında) **baskı kutusunu** ayarla:
     - **Otomatik bul** ile göğüs bölgesi önerisini al, sonra sürükleyerek düzelt.
     - Tişört fotoğrafta eğikse kutuyu **döndür**. Perspektif varsa **4 köşe** moduna geç ve köşeleri yaka ile omuz çizgisine oturt.
     - **Gölge** ve **kırışıklık** kaydırıcılarıyla tasarımın kumaşa oturmasını canlı önizlemede ayarla. Varsayılan değerler 0,6 ve 0,35'tir.
     - Arka veya kol baskısı için ayrı kutular ekle.
   - Drive'a elle koyduğun dosyalar için **Drive'dan ekle** düğmesini kullan.

Daha sonra profili değiştirip kaydedersen, bağlı ilanlara neyin değişeceği önizlenir. Onaylarsan ilanlar güncellenir.

## 4. Mockup üret ve taslakları oluştur

**Mockup** sayfasında (ya da Tasarım Yükle'nin sonundaki düğmeyle):

1. **Bölüm**ü seç.
2. **SKU**'ları seç. "Tüm profillerle listelenmişleri gizle" ile yalnızca eksikleri görebilirsin.
3. **Profil**leri seç. Birden fazla seçilebilir.
4. Özet kartı kaç taslak oluşacağını ve neyin atlanacağını gösterir: zaten var olanlar ve renk uyumsuzları.
5. **Mockup üret**'e bas. Görsel istemiyorsan **Yalnızca taslak oluştur, görselsiz** de seçilebilir. Mockup'lar tarayıcıda çizilir; hepsi tek ekranda görünür:
   - Her ilana girecek görselleri seç ve sırala.
   - Beğenmediğini **Tekrar çiz**.
6. **Hepsini sırayla Drive'a yükle.** Görseller Drive'a yüklenir ve taslak ilanlara bağlanır. Bağlantı koparsa tekrar bastığında kaldığı yerden devam eder.
7. Sonuçtaki **Toplu Düzenle'de aç** ile eşitlenmemiş taslaklara geç.

Bu aşamada henüz Etsy'ye hiçbir şey gitmez.

## 5. Kontrol et ve Etsy'ye gönder

**Tek ilan:**

1. **Listelemeler → ilan.** Başlık, açıklama, fiyat tablosu ve görsellere son kez bak.
2. **Deneme: Etsy'ye ne gidecek?** Gönderilecek her şeyi gösterir; hiçbir şey göndermez.
3. **Kaydet ve Etsy'ye Gönder.** Etsy'de **taslak** oluşur.

**Toplu:**

1. **Toplu Düzenle**'de satırları seç, gerekirse **Toplu Değişiklik** uygula ve **Kaydet**.
2. **Seçilenleri Etsy'ye Gönder.** Hata alanlar için **Hatalıları tekrar dene**.

Son olarak Etsy panelinde taslakları kontrol et ve **yayına al**. Uygulama ilanları kendisi yayınlamaz.

> Gönderilmiş bir ilanı uygulamada değiştirirsen ilan "değişti" olarak işaretlenir. Tekrar gönderince Etsy'deki aynı taslak/ilan güncellenir.

## 6. Ads takibi

İlan sayfasındaki **Ads** anahtarını aç ve bağlantıdan Etsy Ads sayfasına git; reklamı Etsy'de sen aç. Etsy'nin Ads API'si olmadığı için anahtar yalnızca takip içindir. Listede **Ads** filtresiyle hangi ilanların reklamda olduğunu görürsün.

---

## Senkron: ne zaman, hangisi?

| Durum | Ne yapmalı |
| --- | --- |
| Etsy panelinde ilan sildin, yayınladın ya da düzenledin | **Listelemeler → Tüm listeleri senkron et** |
| Etsy'de bölüm ekledin ya da yeniden adlandırdın | **Bölümler ↔ Etsy** senkronu |
| Drive'da klasör ya da dosya adını elle değiştirdin, sildin ya da çöpe attın | İlgili Drive senkronu (klasörler / tasarım dosyaları / boş mockuplar / üretilen mockuplar) |
| Etsy'de kargo profili veya iade politikası değişti | **Etsy kargo / iade / hazırlık** senkronu |
| Genel temizlik | **Ayarlar → Hepsini senkron et** |

Her senkron önce plan gösterir. Emin olmadığın maddelerin işaretini kaldır. Drive'da artık olmayan dosyaların kayıtları "Veritabanından silinecek" olarak işaretli gelir; uygulayınca veritabanından silinir. Drive'da hiçbir şey silinmez.

---

## Sık karşılaşılanlar

- **"Drive'da bulunamadı":** dosya elle silinmiş ya da taşınmış olabilir. İlgili senkronu çalıştır: kayıt silinir. Dosyayı tutmak istiyorsan senkrondan önce **Drive'dan ekle** ile yeniden seç.
- **"Uyumlu boş mockup bulunamadı":** profilde, SKU'nun mürekkep tonuna uyan renkte boş mockup yok. Örneğin açık mürekkepli tasarım için koyu tişört mockup'ı gerekir.
- **Mockup sayfasında filtre:** görseller çizildikten sonra üstteki Tişört türü / Cinsiyet / Görünüm / Tasarım yeri seçimleriyle görünenleri süz; "Tümünü seç / temizle" yalnızca görünenlere uygulanır. "Long Sleeve mockup'ı bu profilde Long Sleeve bedeni olmadığı için atlandı" notu, türü profilin bedenleriyle uyuşmayan mockup'ın atlandığını söyler (Ayarlar > Boş mockup seçenekleri'nde kural yazılıdır).
- **Etsy'de renk görselleri:** renk varyasyonlu ilan Etsy'ye gönderilince her rengin ilk mockup görseli o rengin varyasyon görseli olur; deneme planında "Varyasyon görselleri" adımında görürsün. Başarısız olursa gönderim yine tamamlanır, günlükte uyarı çıkar.
- **"Bu profilde yüklenmiş boş mockup yok":** önce Boş Mockuplar sayfasından boş mockup yükleyip profile bağla.
- **İlan profil değişikliğini almıyor:** ilan elle düzenlendiği için profilden kopmuştur. İlan sayfasında **Profile geri bağla**'ya bas.
- **İçe aktarılan ilan düzenlenemiyor:** bu kasıtlı. Mağazadan gelen ilanlar salt okunurdur.
- **"Google Picker ayarlı değil" uyarısı / Ana klasörü seç gri:** Vercel'e `GOOGLE_PICKER_API_KEY` ve `GOOGLE_CLOUD_PROJECT_NUMBER` eklenmemiş ya da eklendikten sonra yeniden deploy edilmemiş.
