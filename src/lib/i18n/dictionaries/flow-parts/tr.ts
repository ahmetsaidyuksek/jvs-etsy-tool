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
} as const;
