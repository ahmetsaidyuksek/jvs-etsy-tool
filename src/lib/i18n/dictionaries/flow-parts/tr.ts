// Liste üret akışı, bildirimler, katalog, Drive klasörleri ve varsayılan eşitleme — Türkçe kaynak. tr.ts içine yayılır.
export const flowPartsTr = {
  defsync: {
    label: "Kaydedince uygulamanın taslaklarına ve profillere de uygula (eşitle)",
    hint: "Uygulamanın Etsy'ye gönderdiği ya da göndereceği TASLAK ilanlar ve tüm profiller bu değerlerle güncellenir; Etsy'deki taslakta eski değerler bir sonraki gönderimde bunlarla değiştirilir. Mağazadan içe aktarılan ve yayındaki ilanlara dokunulmaz.",
    applied: "Kaydedildi ve eşitlendi: {listings} taslak, {profiles} profil ({dirty} taslak Etsy'de bir sonraki gönderimde güncellenecek).",
  },
  droots: {
    "title": "Özellik klasörleri",
    "intro": "Drive'da ayrı klasörü olan her özellik için kök klasörü ayrı seçebilirsin. Seçmezsen ana klasörün altındaki varsayılan alt klasör kullanılır. Hiçbir dosya silinmez.",
    "kinds": {
      "designs": "Tasarımlar (bölümler)",
      "profiles": "Profiller",
      "mockupLibrary": "Mockup şablonları",
      "backups": "Yedekler"
    },
    "designsHint": "Ana klasör: yukarıdaki \"Klasör seç\" ile değişir",
    "default": "Varsayılan: {root} / {name}",
    "pick": "Klasör seç",
    "pickTitle": "{kind} için klasör seç",
    "useDefault": "Varsayılana dön",
    "dialogTitle": "Klasörü değiştir",
    "dialogBody": "{kind} bundan sonra \"{name}\" klasörüne kaydedilecek.",
    "moveLabel": "Mevcut dosyaları/klasörleri bu klasöre taşı",
    "moveHint": "Profillerde her profil klasörü, mockup şablonlarında her dosya taşınır. Hiçbir şey silinmez; işaretlemezsen eskiler yerinde kalır.",
    "set": "Klasör ayarlandı: {name} ({moved} öğe taşındı)",
    "failed": "{count} öğe taşınamadı; Sağlık ve senkron sayfasından tekrar deneyebilirsin.",
    "reset": "Varsayılan klasöre dönüldü"
  },
  ctlg: {
    "title": "Katalog",
    "subtitle": "Sattığın ve satacağın boş ürünler: kategori → marka → model. Her modelin bedenlerini gör, renklerini kendin ekle; buradan mockup şablonu renklerini ve yeni profilleri hazırlarsın.",
    "categoriesAria": "Katalog kategorileri",
    "cat": {
      "clothing": "Giyim",
      "gangSheet": "DTF gang sheet",
      "jewelry": "Takı",
      "yardSign": "Bahçe tabelası",
      "ornament": "Süs (ornament)",
      "drinkware": "Bardak ve kupa",
      "bag": "Çanta",
      "wallArt": "Tablo ve poster",
      "hat": "Şapka",
      "doormat": "Paspas"
    },
    "jewelryEmptyTitle": "Takı kategorisi henüz boş",
    "jewelryEmpty": "Takı ürünlerini beraber, adım adım ekleyeceğiz.",
    "emptyTitle": "Bu kategoride model yok",
    "empty": "Model eklemek için bana yazman yeterli.",
    "filters": {
      "brand": "Marka",
      "all": "Tümü",
      "kind": "Tür",
      "colorBlast": "Color Blast",
      "audience": "Kime",
      "search": "Model ara (ör. 1717, hoodie, baby tee)"
    },
    "genericBrand": "Genel",
    "kind": {
      "tee": "Kısa kollu tişört",
      "longSleeve": "Uzun kollu tişört",
      "pocketTee": "Cepli tişört",
      "tank": "Atlet",
      "vneck": "V yaka",
      "babyTee": "Baby tee",
      "crop": "Crop",
      "raglan": "Raglan",
      "polo": "Polo",
      "crewneck": "Sweatshirt",
      "hoodie": "Kapüşonlu (hoodie)",
      "zipHoodie": "Fermuarlı hoodie / ceket",
      "quarterZip": "Yarım fermuarlı",
      "sweatpants": "Eşofman altı",
      "sweatShorts": "Sweat şort",
      "shorts": "Şort",
      "onesie": "Bebek zıbın",
      "gangSheet": "Gang sheet",
      "yardSign": "Tabela",
      "ornament": "Süs",
      "mug": "Kupa",
      "tumbler": "Termos bardak",
      "glass": "Cam bardak",
      "tote": "Bez çanta",
      "otherBag": "Çanta",
      "canvas": "Kanvas tablo",
      "poster": "Poster",
      "framedPoster": "Çerçeveli poster",
      "cap": "Şapka",
      "trucker": "Trucker şapka",
      "beanie": "Bere",
      "doormat": "Paspas"
    },
    "aud": {
      "adult": "Yetişkin",
      "unisex": "Unisex",
      "women": "Kadın",
      "men": "Erkek",
      "kids": "Çocuk",
      "boy": "Erkek çocuk",
      "girl": "Kız çocuk",
      "baby": "Bebek"
    },
    "audience": {
      "unisex": "Yetişkin unisex",
      "women": "Kadın",
      "men": "Erkek",
      "youth": "Çocuk (youth)",
      "toddler": "Küçük çocuk (toddler)",
      "baby": "Bebek"
    },
    "count": "{count} model",
    "noMatch": "Bu süzgeçlere uyan model yok.",
    "noColors": "Renk yok",
    "sizesTypical": "(tipik aralık; marka sayfasından kontrol et)",
    "colorsNote": "Renkleri sen eklersin: adı yazınca renk kodu ve ton otomatik seçilir, istersen elle değiştirirsin. Renk noktaları yalnızca ekranda göstermek içindir.",
    "colors": {
      "added": "{added} renk eklendi, {skipped} renk zaten vardı.",
      "newLabel": "Renk adı",
      "newPlaceholder": "ör. Pepper ya da Black, White, Navy",
      "addMany": "{count} renk ekle",
      "newHint": "Birden çok rengi virgülle ya da alt alta yapıştırarak tek seferde ekleyebilirsin; o zaman renk kodu ve ton her ad için otomatik seçilir.",
      "copyLabel": "Başka modelin renklerini kopyala",
      "copyRun": "Renkleri kopyala",
      "deleted": "{count} renk silindi.",
      "deleteSelected": "Seçilenleri sil",
      "empty": "Bu modelde henüz renk yok. Yukarıdan ekle.",
      "toggleShade": "Tonu değiştir (açık/koyu)"
    }
  },
  notify: {
    "title": "Bildirimler",
    "description": "Kurulum adımları ve son olaylar",
    "aria": "Bildirimler",
    "ariaCount": "Bildirimler ({count} yeni ya da eksik)",
    "tabs": {
      "notifications": "Bildirimler",
      "setup": "Kurulum"
    },
    "loading": "Yükleniyor…",
    "empty": "Henüz bildirim yok. Yeni sipariş, senkron sonucu ya da hata olunca burada görünür.",
    "readAll": "Tümünü okundu yap",
    "clear": "Temizle",
    "optional": "(isteğe bağlı)",
    "setupProgress": "{done}/{total} adım tamam",
    "kinds": {
      "sale": {
        "title": "Yeni sipariş {total}",
        "body": "{items} ürün · {title}"
      },
      "listingsNew": {
        "title": "Etsy'den {count} yeni ilan geldi",
        "body": "Mağazada yeni ilan bulundu ve uygulamaya alındı (salt okunur)."
      },
      "listingsChanged": {
        "title": "Etsy'de {count} ilan değişti",
        "body": "Değişiklikler senkronla uygulamaya alındı."
      },
      "listingsMissing": {
        "title": "{count} ilan Etsy'de bulunamadı",
        "body": "Silinmiş ya da süresi dolmuş olabilir; Sağlık ve senkron sayfasına bak."
      },
      "pushFailed": {
        "title": "Etsy'ye gönderilemedi: {name}",
        "body": "{error}"
      },
      "syncIssues": {
        "title": "Senkron kontrolünde {issues} sorun, {errors} hata",
        "body": "Gece kontrolü; Sağlık ve senkron sayfasından eşleyebilirsin."
      },
      "backupFailed": {
        "title": "Drive yedeği alınamadı",
        "body": "{message}"
      },
      "draftsSent": {
        "title": "{count} taslak Etsy'ye gönderildi",
        "body": "Liste üret akışından; yayınlamak için Etsy'de kontrol et."
      }
    },
    "setup": {
      "etsyConnected": {
        "title": "Etsy mağazasını bağla",
        "hint": "Ayarlar → Etsy Bağlantısı. İlanları okumak ve taslak göndermek için gerekir."
      },
      "driveConnected": {
        "title": "Google Drive'ı bağla",
        "hint": "Tasarımlar, mockuplar ve yedekler Drive'da tutulur."
      },
      "driveRoot": {
        "title": "Drive ana klasörünü seç",
        "hint": "Tasarımların (bölümlerin) kök klasörü."
      },
      "pickerConfigured": {
        "title": "Drive klasör seçiciyi kur",
        "hint": "Klasörü Drive'dan seçebilmek için Picker API anahtarı."
      },
      "cronSecret": {
        "title": "Gece işleri için CRON_SECRET tanımla",
        "hint": "Gece senkron kontrolü, sipariş bildirimi ve temizlik bununla çalışır."
      },
      "shipping": {
        "title": "Varsayılan kargo profili",
        "hint": "Ayarlar → Varsayılan Listeleme Ayarları."
      },
      "returnPolicy": {
        "title": "Varsayılan iade politikası",
        "hint": "Ayarlar → Varsayılan Listeleme Ayarları."
      },
      "readiness": {
        "title": "Varsayılan hazırlık süresi",
        "hint": "Ayarlar → Varsayılan Listeleme Ayarları (processing profile)."
      },
      "taxonomy": {
        "title": "Varsayılan Etsy kategorisi",
        "hint": "Ayarlar → Varsayılan Listeleme Ayarları."
      },
      "section": {
        "title": "İlk bölümü oluştur",
        "hint": "Tasarımlar bölümlere (Drive klasörlerine) yüklenir."
      },
      "profile": {
        "title": "En az bir aktif profil",
        "hint": "Profil = ürün, bedenler, renkler, fiyat; ilanlar profilden üretilir."
      },
      "mockupTemplate": {
        "title": "Mockup şablonu yükle",
        "hint": "Her renk için boş ürün fotoğrafı; mockup üretimi bunları kullanır."
      },
      "catalogColors": {
        "title": "Katalogda model renklerini ekle",
        "hint": "Kullandığın modellere renklerini ekle; profil ve şablon renkleri buradan hazırlanır."
      }
    }
  },
  gen: {
    "stepPick": "Tasarım seç",
    "subtitle": "Drive'a yüklediğin tasarımların bölümleri. Bir bölüm seç: henüz ilanı olmayan tasarımlar hazır seçili gelir; sonra mockuplar üretilir, başlık ve etiketler otomatik bulunur, taslaklar Etsy'ye gönderilir.",
    "search": "Bölüm ara",
    "onlyUnlisted": "Yalnızca ilanı olmayanlar ({count})",
    "summary": "{sections} bölümde tasarım var · {unlisted} tasarımın ilanı yok",
    "uploadNew": "Sıfırdan tasarım at",
    "driveMissing": "Google Drive bağlı değil; tasarım önizlemeleri ve mockup üretimi için Ayarlar'dan bağla.",
    "noSections": "Henüz bölüm yok. İlk tasarımlarını yükleyerek başla.",
    "noMatch": "Aramaya uyan bölüm yok.",
    "ready": "{count} tasarım",
    "unlisted": "{count} ilansız",
    "allListed": "Hepsi listelendi",
    "emptySection": "Bu bölümde yüklü tasarım yok; tıklayınca yükleme ekranı açılır.",
    "openUnlisted": "İlanı olmayan tasarımlar seçili açılır.",
    "openAll": "Tüm tasarımlar listelendi; yine de yeni profillerle listeleyebilirsin.",
    "autoTitle": "Otomatik başlık ve etiket",
    "autoHint": "Bölüm adından arama ifadesi çıkarılır; Etsy'de o nişte en çok kullanılan etiketler ve başlık ifadeleri (Niş bulucu, yalnızca okuma) ve etiket kütüphanen birleştirilir. Yapay zekâ kullanılmaz; sonucu düzenleyebilirsin, kaydetmeden hiçbir şey değişmez.",
    "autoRunAll": "Tümü için bul ({count})",
    "autoRunSelected": "Seçilenler için bul ({count})",
    "autoTagsOnly": "Yalnızca etiketleri tamamla",
    "autoApplied": "{count} ilana başlık ve etiket önerildi; kontrol edip kaydet.",
    "autoDone": "{count} ilan dolduruldu ({etsy} tanesi Etsy rakip verisiyle).",
    "autoLibraryOnly": "Etsy araması yapılamadı; yalnızca bölüm adı ve etiket kütüphanesi kullanıldı.",
    "autoFailed": "Otomatik başlık/etiket bulunamadı.",
    "saveSend": "Kaydet ve Etsy'ye taslak gönder"
  },
} as const;
