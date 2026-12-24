# P0.2 · İşletme yedeği ve kurtarma

## Kapsam

Haftalık görev, bağlı her Google Drive hesabının çalışma alanını ve sahip üyeliğini sunucudaki kayıtlardan doğrular. Her çalışma alanı için ayrı bir şifreli dosya oluşturur. Aktif ve arşivlenmiş mağazalar aynı çalışma alanının dosyasına girer. Bir mağazanın hata vermesi o çalışma alanındaki işlemi durdurur. Görev diğer çalışma alanlarıyla devam eder. Süre sınırı nedeniyle ertelenen işler ve hatalar için çağrı başarısız sonuç döndürür. Bir sonraki haftada başlangıç sırası değişir.

- Katalog, tasarımlar, profiller, mağazaya özel profil ayarları ve bölüm eşlemeleri, ilanlar, siparişler, reklam giderleri ve etkinlik kayıtları her satırın çalışma alanı ve varsa mağaza kimliğiyle saklanır. Drive dosyaları için dosya referansları saklanır.
- Ayar anahtarları çalışma alanı ve mağaza önekleriyle doğrulanır. Tanınmayan ayarların yalnızca sayısı kaydedilir. Alan ve anahtar listeleri [policy.ts](src/lib/backup/policy.ts) dosyasındadır.
- Kapsam bilgileri ortamı, çalışma alanının kimliğini ve kuruluş zamanını, mağazaların yerel ve Etsy kimliklerini ve bağlantı türlerini içerir. Eski Etsy bağlantı bağı yalnızca ilk işletmede doğrulanır.
- Platform kayıtları, oturumlar, üyelikler, Google ve Etsy bağlantıları ve erişim anahtarları için bağımsız platform yedeği gerekir. Kurtarma sırasında mağaza kayıtlarını ve sahiplik bilgilerini platform sağlar.

## Saklama ve hata durumları

JSON v3, önceki EBK1 şifreli dosya biçimini kullanır. Erişim için dosya oluşturulurken geçerli olan `SESSION_SECRET` gerekir. Anahtar değişiminde eski sürümü yetkili gizli bilgi deposunda koruyun. Dosya ve anahtarı birlikte paylaşmayın.

- Açılmış JSON sınırı 128 MiB, mevcut Drive yükleme sınırı 10 MiB. Yükleme sonrasında dosya geri okunup şifreli içerikle karşılaştırılır. Doğrulama veya adlandırma yarım kalırsa eski dosya temizliği başlamaz. `pending-` ile başlayan dosyalar geçerli yedek sayılmaz ve otomatik temizlenmez.
- Aynı ortam, işletme ve kuruluş zamanına ait en yeni sekiz v3 dosya tutulur. Eski v1 dosyaları bağlantı bilgisi içerebilir. Bunları hassas veri olarak saklayın. Mevcut şifre çözme aracı v1 dosyasını açabilir. Otomatik kurtarma yalnızca v3 dosyalarını kabul eder. Önceki sürümler ayrı saklanır.
- Şema geçmişi alınamazsa veya eski mağaza bağlantı kayıtları çelişirse işlemi durdurup platform kayıtlarını doğrulayın. Bir mağazayı tahminle bağlamayın.

## Geri dönüş planı

1. Gerçek bir değişiklik öncesinde mevcut sürümü, bağımsız platform yedeğini, Drive dosyalarına erişimi ve doğru ortamın şifreli işletme yedeğini doğrulayın. Platform yedeği doğrulanamıyorsa veri taşımasına başlamayın.
2. Sorun halinde yazan işleri durdurun. Uygulama sürümünü geri almak mevcut verileri geri getirmez. Veri değişmediyse önceki uygulama sürümüne dönmek yeterli olabilir.
3. Kayıp varsa aynı ortamda izole bir kurtarma hedefi hazırlayın. Orijinal işletme kaydı, mağaza eşlemeleri, bağlantı bağı ve şema geçmişi platform tarafından korunmuş olmalı. Hedefteki kapsam içi iş tabloları boş olmalı. Canlı tabloları boşaltmayın.
4. [Kurtarma işlevi](src/lib/backup/recovery.ts) yalnızca sunucu içinde, doğrulanmış çalışma alanının `withJobScope(workspaceId, null, callback)` bağlamında çağrılır. Çalışma alanı kimliğini bağımsız platform kaydından alın. Otomatik tetikleyici ve kullanıcıya açık uç yoktur. Eşleşmeyen ortam, farklı mağaza listesi, belirsiz eski mağaza verileri, bozuk dosya veya dolu hedefte işlem reddedilir. Bir satır bile yazılamazsa işlem bütünüyle geri alınır.
5. Tablo sayılarını, mağaza bazında gider toplamlarını, para birimlerini, bilinen ayarları ve örnek Drive referanslarını kaynakla karşılaştırın. Fark varsa hedefi kullanıma almayın. Canlı ortama geçiş ayrıca onaylanır.

Bu planın hazırlanması platform yedeği alındığını, kurtarma provası yapıldığını veya canlı verilerin doğrulandığını göstermez.
