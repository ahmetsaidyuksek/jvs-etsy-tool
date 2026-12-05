// Liste üret, bildirimler, katalog, stüdyo, Drive klasörleri — Türkçe kaynak. tr.ts içine yayılır.
export const flowPartsTr = {
  defsync: {
    label: "Kaydedince uygulamanın taslaklarına ve profillere de uygula (eşitle)",
    hint: "Uygulamanın Etsy'ye gönderdiği ya da göndereceği TASLAK ilanlar ve tüm profiller bu değerlerle güncellenir; Etsy'deki taslakta eski değerler bir sonraki gönderimde bunlarla değiştirilir. Mağazadan içe aktarılan ve yayındaki ilanlara dokunulmaz.",
    applied: "Kaydedildi ve eşitlendi: {listings} taslak, {profiles} profil ({dirty} taslak Etsy'de bir sonraki gönderimde güncellenecek)."
  },
  droots: {
    title: "Özellik klasörleri",
    intro: "Ana klasörün altında her katalog ana türü (ör. Giyim) için ayrı klasör açılır; profiller, mockup şablonları, katalog görselleri ve tasarımlar ilgili türün altına kaydedilir. Yedekler ve tasarım stüdyosu ana klasörde durur. İstersen özellik başına başka bir klasör seçebilirsin.",
    kinds: {
      designs: "Tasarımlar (bölümler)",
      profiles: "Profiller",
      mockupLibrary: "Mockup şablonları",
      backups: "Yedekler",
      studio: "Tasarım stüdyosu",
      catalog: "Katalog görselleri"
    },
    designsHint: "Ana klasör: yukarıdaki \"Klasör seç\" ile değişir",
    default: "Varsayılan: {root} / {name}",
    pick: "Klasör seç",
    pickTitle: "{kind} için klasör seç",
    useDefault: "Varsayılana dön",
    dialogTitle: "Klasörü değiştir",
    dialogBody: "{kind} bundan sonra \"{name}\" klasörüne kaydedilecek.",
    moveLabel: "Mevcut dosyaları/klasörleri bu klasöre taşı",
    moveHint: "Profillerde her profil klasörü, mockup şablonlarında her dosya taşınır. Hiçbir şey silinmez; işaretlemezsen eskiler yerinde kalır.",
    set: "Klasör ayarlandı: {name} ({moved} öğe taşındı)",
    failed: "{count} öğe taşınamadı; Sağlık ve senkron sayfasından tekrar deneyebilirsin.",
    reset: "Varsayılan klasöre dönüldü",
    categoryPh: "‹Ana tür›",
    sectionPh: "‹Bölüm›"
  },
  notify: {
    title: "Bildirimler",
    description: "Kurulum adımları ve son olaylar",
    aria: "Bildirimler",
    ariaCount: "Bildirimler ({count} yeni ya da eksik)",
    tabs: {
      notifications: "Bildirimler",
      setup: "Kurulum"
    },
    loading: "Yükleniyor…",
    empty: "Henüz bildirim yok. Yeni sipariş, senkron sonucu ya da hata olunca burada görünür.",
    readAll: "Tümünü okundu yap",
    clear: "Temizle",
    optional: "(isteğe bağlı)",
    setupProgress: "{done}/{total} adım tamam",
    kinds: {
      sale: {
        title: "Yeni sipariş {total}",
        body: "{items} ürün · {title}"
      },
      listingsNew: {
        title: "Etsy'den {count} yeni ilan geldi",
        body: "Mağazada yeni ilan bulundu ve uygulamaya alındı (salt okunur)."
      },
      listingsChanged: {
        title: "Etsy'de {count} ilan değişti",
        body: "Değişiklikler senkronla uygulamaya alındı."
      },
      listingsMissing: {
        title: "{count} ilan Etsy'de bulunamadı",
        body: "Silinmiş ya da süresi dolmuş olabilir; Sağlık ve senkron sayfasına bak."
      },
      pushFailed: {
        title: "Etsy'ye gönderilemedi: {name}",
        body: "{error}"
      },
      syncIssues: {
        title: "Senkron kontrolünde {issues} sorun, {errors} hata",
        body: "Gece kontrolü; Sağlık ve senkron sayfasından eşleyebilirsin."
      },
      backupFailed: {
        title: "Drive yedeği alınamadı",
        body: "{message}"
      },
      draftsSent: {
        title: "{count} taslak Etsy'ye gönderildi",
        body: "Liste üret akışından; yayınlamak için Etsy'de kontrol et."
      }
    },
    setup: {
      etsyConnected: {
        title: "Etsy mağazasını bağla",
        hint: "Ayarlar → Etsy Bağlantısı. İlanları okumak ve taslak göndermek için gerekir."
      },
      driveConnected: {
        title: "Google Drive'ı bağla",
        hint: "Tasarımlar, mockuplar ve yedekler Drive'da tutulur."
      },
      driveRoot: {
        title: "Drive ana klasörünü seç",
        hint: "Tasarımların (bölümlerin) kök klasörü."
      },
      pickerConfigured: {
        title: "Drive klasör seçiciyi kur",
        hint: "Klasörü Drive'dan seçebilmek için Picker API anahtarı."
      },
      cronSecret: {
        title: "Gece işleri için CRON_SECRET tanımla",
        hint: "Gece senkron kontrolü, sipariş bildirimi ve temizlik bununla çalışır."
      },
      shipping: {
        title: "Varsayılan kargo profili",
        hint: "Ayarlar → Varsayılan Listeleme Ayarları."
      },
      returnPolicy: {
        title: "Varsayılan iade politikası",
        hint: "Ayarlar → Varsayılan Listeleme Ayarları."
      },
      readiness: {
        title: "Varsayılan hazırlık süresi",
        hint: "Ayarlar → Varsayılan Listeleme Ayarları (processing profile)."
      },
      taxonomy: {
        title: "Varsayılan Etsy kategorisi",
        hint: "Ayarlar → Varsayılan Listeleme Ayarları."
      },
      section: {
        title: "İlk bölümü oluştur",
        hint: "Tasarımlar bölümlere (Drive klasörlerine) yüklenir."
      },
      profile: {
        title: "En az bir aktif profil",
        hint: "Profil = ürün, bedenler, renkler, fiyat; ilanlar profilden üretilir."
      },
      mockupTemplate: {
        title: "Mockup şablonu yükle",
        hint: "Her renk için boş ürün fotoğrafı; mockup üretimi bunları kullanır."
      },
      catalogColors: {
        title: "Katalogda model renklerini ekle",
        hint: "Kullandığın modellere renklerini ekle; profil ve şablon renkleri buradan hazırlanır."
      }
    }
  },
  gen: {
    stepPick: "Tasarım seç",
    subtitle: "Bölüm seç, tasarımlardan ilan üret.",
    search: "Bölüm ara",
    onlyUnlisted: "Yalnızca ilanı olmayanlar ({count})",
    summary: "{sections} bölümde tasarım var · {unlisted} tasarımın ilanı yok",
    uploadNew: "Sıfırdan tasarım at",
    driveMissing: "Google Drive bağlı değil; tasarım önizlemeleri ve mockup üretimi için Ayarlar'dan bağla.",
    noSections: "Henüz bölüm yok. İlk tasarımlarını yükleyerek başla.",
    noMatch: "Aramaya uyan bölüm yok.",
    ready: "{count} tasarım",
    unlisted: "{count} ilansız",
    allListed: "Hepsi listelendi",
    emptySection: "Tasarım yok · yüklemek için tıkla",
    openUnlisted: "İlanı olmayan tasarımlar seçili açılır.",
    openAll: "Tüm tasarımlar listelendi; yine de yeni profillerle listeleyebilirsin.",
    autoTitle: "Otomatik başlık ve etiket",
    autoHint: "Bölüm adından arama ifadesi çıkarılır; Etsy'de o nişte en çok kullanılan etiketler ve başlık ifadeleri (Niş bulucu, yalnızca okuma) ve etiket kütüphanen birleştirilir. Yapay zekâ kullanılmaz; sonucu düzenleyebilirsin, kaydetmeden hiçbir şey değişmez.",
    autoRunAll: "Tümü için bul ({count})",
    autoRunSelected: "Seçilenler için bul ({count})",
    autoTagsOnly: "Yalnızca etiketleri tamamla",
    autoApplied: "{count} ilana başlık ve etiket önerildi; kontrol edip kaydet.",
    autoDone: "{count} ilan dolduruldu ({etsy} tanesi Etsy rakip verisiyle).",
    autoLibraryOnly: "Etsy araması yapılamadı; yalnızca bölüm adı ve etiket kütüphanesi kullanıldı.",
    autoFailed: "Otomatik başlık/etiket bulunamadı.",
    saveSend: "Kaydet ve Etsy'ye taslak gönder",
    uploadPageHint: "Baskı dosyalarını yükle; SKU'lara gruplanıp doğrudan Google Drive'a gider. Mockup üretimi ve ilan oluşturma Liste üret ekranındadır."
  },
  ctlg: {
    title: "Katalog",
    subtitle: "Sattığın ürünler: tür, marka, model.",
    noColors: "Renk yok",
    filters: {
      search: "Model ara"
    },
    cats: {
      newLabel: "Yeni ana tür",
      newPlaceholder: "ör. Giyim, DTF gang sheet, Takı",
      add: "Ana tür ekle",
      empty: "Katalog boş. Yukarıdan ilk ana türünü ekle (ör. Giyim), sonra içine girip markaları ve modelleri ekle.",
      counts: "{brands} marka · {models} model",
      added: "Ana tür eklendi: {name}",
      rename: "{name} adını değiştir",
      delete: "{name} ana türünü sil",
      confirmDelete: "\"{name}\" ana türü silinsin mi? İçindeki {brands} marka ve {models} model de silinir (ortak renk listesi değişmez). Bu modellere bağlı profillerin model seçimi temizlenir. Geri alınamaz.",
      deleted: "Ana tür silindi: {name}"
    },
    brands: {
      newLabel: "Yeni marka",
      newPlaceholder: "ör. Comfort Colors, Gildan, Bella+Canvas",
      add: "Marka ekle",
      added: "Marka eklendi: {name}",
      empty: "Bu ana türde henüz marka yok. Yukarıdan ekle.",
      rename: "{name} adını değiştir",
      delete: "{name} markasını sil",
      confirmDelete: "\"{name}\" markası silinsin mi? İçindeki {models} model de silinir (ortak renk listesi değişmez). Geri alınamaz.",
      deleted: "Marka silindi: {name}",
      counts: "{models} model"
    },
    model: {
      add: "Model ekle",
      empty: "Bu markada model yok.",
      addTitle: "{brand} için yeni model",
      editTitle: "Modeli düzenle",
      hint: "Yalnızca ad zorunlu. Bedenleri tabloya tek tek ekle (ya da hazır setler); beden girince ölçü tablosu ve maliyet açılır. Renkler ortak listeden seçilir.",
      code: "Model kodu",
      name: "Model adı",
      namePh: "ör. Heavyweight Adult Tee",
      kind: "Tür",
      kindPh: "ör. Kısa kollu tişört",
      audience: "Cinsiyet",
      audiencePh: "ör. Women",
      sizes: "Bedenler / ölçüler",
      sizesHint: "{count} beden",
      chart: "Ölçü tablosu (isteğe bağlı; satır başına: beden genişlik boy kol, inç)",
      chartHint: "{ok}/{total} satır okundu",
      care: "Bakım",
      notes: "Notlar",
      create: "Modeli ekle",
      save: "Kaydet",
      created: "Model eklendi: {name}",
      updated: "Model güncellendi",
      nameRequired: "Model adı gerekli.",
      edit: "Düzenle",
      delete: "Modeli sil",
      confirmDelete: "\"{name}\" modeli silinsin mi? Modelin {colors} renk seçimi de kalkar (renkler ortak listede kalır). Geri alınamaz.",
      deleted: "Model silindi",
      printPlaces: "Baskı yerleri",
      mockupViews: "Mockup görünümleri",
      removeChip: "{name} kaldır",
      chipAdd: "Ekle (Enter)",
      ageGroup: "Yaş grubu",
      genderHint: "Unisex modelde ikisi de işaretli; örneğin kadın modelinde yalnızca Kadın.",
      placesHint: "Modelin türüne göre: kısa kolda omuzlar, uzun kolda kol iç/dış, şortta yalnızca göğüs/sırt/cep.",
      angleLabel: "Yön / Konum",
      pickModelFirst: "Önce ürün modelini seçin"
    },
    err: {
      name: "Ad 1-{max} karakter olmalı.",
      exists: "\"{name}\" zaten var.",
      notFound: "Kayıt bulunamadı."
    },
    colors: {
      tooMany: "Bir modelde en fazla {max} renk olabilir."
    },
    rename: "Yeniden adlandır",
    delete: "Sil",
    colorsCard: {
      title: "Renkler",
      open: "Renkler listesini aç",
      subtitle: "Tüm sistemin tek renk listesi.",
      mockupNote: "Renkler ortak listeden gelir; yeni renk eklemek ya da düzenlemek için:",
      mockupNoColors: "Mockup yüklemek için önce ortak listeye renk ekle:"
    },
    pick: {
      count: "{on} / {total} seçili",
      hint: "Rengin üstüne tıkla: modele eklenir ya da çıkar, anında kaydedilir. Yeni renk burada oluşturulmaz; ortak listeye eklemek için:",
      showAll: "Tümü",
      showOn: "Modelde olanlar",
      showOff: "Olmayanlar",
      addVisible: "Görünenleri ekle ({count})",
      removeVisible: "Görünenleri çıkar ({count})",
      noShared: "Ortak renk listesi boş. Önce Renkler'e renk ekle, sonra buradan seç.",
      profileHint: "Modelin bedenleri (Size) ve seçili {count} rengi (Color) ile pasif bir profil oluşturur. Etsy'ye hiçbir şey gönderilmez.",
      mockupTitle: "Mockup durumu",
      mockupAll: "Modelin tüm renklerinin boş mockup'ı var.",
      mockupMissing: "{total} rengin {count} tanesinin henüz boş mockup'ı yok:",
      noneOnModel: "Bu modelde henüz renk yok. Düzenle'den ekle."
    },
    sizes: {
      addPh: "Beden ekle (Enter)",
      add: "Bedeni ekle",
      left: "{size} sola",
      right: "{size} sağa",
      remove: "{size} kaldır",
      presets: "Hazır:",
      preset: {
        adult: "Yetişkin XS–5XL",
        youth: "Genç YXS–YXL",
        toddler: "Çocuk 2T–5T",
        baby: "Bebek NB–24M"
      },
      clear: "Tümünü kaldır"
    },
    chart: {
      title: "Ölçü tablosu ve maliyet",
      hint: "Genişlik ve boy girilen bedenler tabloya girer (kol boşsa 0). İnç olarak saklanır.",
      cost: "Maliyet",
      fillCost: "İlk maliyeti boşlara uygula",
      builder: "Chart oluştur",
      builderHint: "Modelin verilerinden PNG çizilir (genişlik 2000 px, tarayıcıda, ücretsiz). Metinler Etsy alıcıları için İngilizce; hepsini değiştirebilirsin. Stil ayarların bu tarayıcıda saklanır, bütün modellerde aynı görünür.",
      kinds: {
        size: "Beden tablosu",
        color: "Renk tablosu",
        care: "Bakım",
        order: "Sipariş adımları",
        details: "Ürün detayları"
      },
      titleLabel: "Başlık (görselin adı da olur)",
      titleHint: "{store_name} = mağaza adı (Stil → Mağaza adı, boşsa Etsy mağazası), {chart_type} = chart türü (Size, Color…). Dosya adı da bu başlıktan oluşur.",
      subtitle: "Alt başlık",
      theme: "Tema",
      themes: {
        light: "Açık",
        dark: "Koyu",
        warm: "Sıcak"
      },
      accent: "Vurgu",
      unit: "Birim",
      units: {
        both: "İnç ve cm",
        in: "İnç",
        cm: "cm"
      },
      sleeve: "Kol uzunluğunu göster",
      order: "Renk sırası",
      lines: "Maddeler (satır başına bir)",
      footer: "Alt not",
      addToModel: "Modele ekle",
      noSizes: "Modelde ölçü tablosu yok; önce Düzenle'den bedenlerin ölçülerini gir.",
      noColors: "Modelde renk yok; önce yukarıdan renk seç.",
      st: {
        title: "Stil",
        hint: "Tüm chart'lar ve modeller için ortak; bu tarayıcıda hatırlanır.",
        reset: "Varsayılana dön",
        tabs: {
          font: "Yazı",
          color: "Renk",
          brand: "Marka",
          layout: "Düzen"
        },
        titleFont: "Başlık yazı tipi",
        bodyFont: "Metin yazı tipi",
        titleSize: "Başlık boyutu",
        bodySize: "Metin boyutu",
        bold: "Kalın metin",
        palettes: {
          light: "Açık",
          dark: "Koyu",
          warm: "Sıcak",
          sage: "Adaçayı",
          navy: "Lacivert",
          blush: "Pudra",
          mono: "Siyah beyaz"
        },
        c: {
          bg: "Arka plan",
          text: "Yazı",
          muted: "Soluk yazı",
          headBg: "Başlık satırı",
          headText: "Başlık satırı yazısı",
          row: "Satır zemini",
          line: "Çizgi",
          accent: "Vurgu"
        },
        bgImage: "Arka plan görseli",
        bgOverlay: "Görsel üstü renk örtüsü",
        radius: "Köşe yuvarlaklığı",
        border: "Çerçeve",
        logo: "Logo",
        shopName: "Mağaza adı",
        slogan: "Slogan (alta)",
        logoPos: "Logo / mağaza adı yeri",
        pos: {
          top: "Üstte",
          bottom: "Altta"
        },
        watermark: "Mağaza adını filigran olarak ekle",
        ratio: "Görsel oranı",
        swatch: "Renk kutucuğu şekli",
        shape: {
          square: "Kare",
          circle: "Daire",
          tee: "Tişört"
        },
        columns: "Sütun sayısı",
        columnsHint: "Renk ve bakım chart'larında; 0 = otomatik.",
        auto: "Otomatik",
        diagram: "Tişört çizimi üzerinde ölçü okları",
        pick: "Seç",
        clear: "Kaldır",
        badImage: "Görsel okunamadı."
      },
      perPage: "Chart başına renk",
      allOnOne: "Hepsi tek chart'ta",
      pagesInfo: "{colors} renk → {pages} chart",
      addedPages: "{name}: {count} chart eklendi.",
      sizesLabel: "Bedenler",
      sizesAll: "Tümü",
      sizesNone: "Hiçbiri",
      sizesColorHint: "İşaretli bedenler renk chart'ının altında \"Sizes:\" satırında yazılır.",
      sizesSizeHint: "İşaretli bedenler ölçü tablosunda gösterilir.",
      open: "Chart oluştur",
      modelPick: "Model",
      design: "Tasarım görseli (renklerin üstüne)",
      designSize: "Tasarım boyutu",
      designHint: "Müşteri tasarımın her renkte nasıl durduğunu görür. Şeffaf PNG önerilir; tişört şekli otomatik seçilir.",
      mockupHint: "Bu profille tasarım üretildiğinde tasarım her rengin üstüne otomatik basılsın: chart tasarımsız olarak boş mockup kütüphanesine eklenir, her renge baskı kutusu konur ve bu profile bağlanır.",
      mockupSave: "Boş mockup olarak kaydet ({count} sayfa)",
      mockupSaved: "{count} renk chart'ı boş mockup olarak eklendi ve profile bağlandı.",
      mockupTooMany: "Bir mockup'ta en fazla {max} kutu olabilir: sayfa başına {max} ya da daha az renk seçin.",
      sizePerModel: "Beden tablosu her model için ayrıdır; diğer chart'lar profildeki tüm modellerin toplamıdır."
    },
    order: {
      alpha: "A–Z",
      darkFirst: "Önce koyular",
      lightFirst: "Önce açıklar",
      list: "Liste sırası"
    },
    tax: {
      title: "Etsy kategorisi",
      none: "Seçilmedi",
      fromType: "ana türden",
      change: "Değiştir",
      useDefault: "Ana türün varsayılanını kullan",
      clear: "Temizle",
      loading: "Etsy kategorileri yükleniyor…",
      typeDefault: "Varsayılan Etsy kategorisi",
      typeHint: "Bu ana türdeki modeller kendi kategorisini seçmezse bu kullanılır (ör. Giyim → T-shirts)."
    },
    costs: {
      title: "Beden başına maliyet",
      hint: "Boş ürünün alış fiyatı (USD). Baskı, ambalaj ve kargo Ayarlar → Etsy Ücretleri → Genel ürün maliyetleri'nde.",
      saved: "Maliyetler kaydedildi."
    },
    matrix: {
      title: "Beden × renk kombinasyonları",
      count: "{on} / {total} var",
      hint: "İşaretli = bu bedende bu renk var. Hücreye, beden başlığına (tüm sütun) ya da renk adına (tüm satır) tıkla; anında kaydedilir. Kapalı olanlar profilde ve ilanda otomatik kapatılır.",
      toggleSize: "{size} sütununu aç/kapat",
      toggleColor: "{color} satırını aç/kapat"
    },
    media: {
      title: "Sabit görseller",
      hint: "Size chart, color chart, bakım talimatı gibi modelin sabit görselleri. Taslak gönderiminde mockup'lardan ve profil sabit fotoğraflarından sonra, bu sırayla ilana eklenir (\"İlana ekle\" açık olanlar). Drive: Katalog görselleri klasörü.",
      nameLabel: "Görselin adı",
      namePh: "ör. Size Chart",
      nameHint: "Dosya adı bu addan oluşur (ör. comfort-colors-1717-size-chart.png). Ad boşsa yüklenen dosyanın adı kullanılır.",
      upload: "Fotoğraf yükle",
      empty: "Henüz sabit görsel yok. Fotoğraf yükle ya da Chart oluştur.",
      include: "İlana ekle",
      left: "Sola taşı",
      right: "Sağa taşı",
      chart: "Chart",
      pending: "Yükleniyor…",
      failed: "Yüklenemedi",
      added: "Eklendi: {name}",
      confirmDelete: "\"{name}\" silinsin mi? Drive'daki dosya çöpe taşınır.",
      noDrive: "Google Drive bağlı değil; görsel yüklemek için Ayarlar → Google Drive."
    },
    multi: {
      title: "Profil oluştur",
      subtitle: "Bir ya da birden çok modelden profil.",
      noModels: "Katalogda model yok. Önce ana tür, marka ve model ekle.",
      colorN: "{count} renk",
      main: "Ana",
      mainHint: "Ana model: ilanın Etsy kategorisi ve {brand} {fabric} {care} kodları bundan gelir.",
      makeMain: "Ana yap",
      styleLabel: "Style adı",
      check: "Kontrol",
      pickHint: "Soldan model seç.",
      single: "Tek model: Size × Color.",
      multi: "{count} model: Style × Size × Color.",
      sizes: "Bedenler ({count})",
      colors: "{count} renk",
      products: "{enabled} açık / {total} kombinasyon (Etsy sınırı {cap})",
      closed: "{count} kombinasyon kapalı",
      missingSizes: "Olmayan bedenler: {list}",
      missingColors: "Olmayan renkler: {list}",
      photos: "İlana eklenecek model görseli: {count}",
      ok: "Profil oluşturulabilir.",
      name: "Profil adı (isteğe bağlı)",
      namePh: "Boşsa model adlarından",
      create: "Profili oluştur",
      createHint: "Profil pasif ve yerel oluşur; fiyatları profil düzenleyicide verirsin. Etsy'ye hiçbir şey gönderilmez.",
      withOthers: "Başka modellerle birlikte profil oluştur →",
      err: {
        dupLabels: "Style adları farklı olmalı.",
        emptyLabel: "Her modele bir Style adı ver.",
        noSizes: "Seçilen modellerde beden yok.",
        noColors: "Seçilen modellerde renk yok.",
        tooManySizes: "Bir varyasyonda en fazla 70 beden olabilir.",
        tooManyColors: "Bir varyasyonda en fazla 70 renk olabilir.",
        tooManyProducts: "Kombinasyon sayısı Etsy sınırını aşıyor; model ya da renk azalt.",
        noneEnabled: "Hiç açık kombinasyon yok.",
        noModels: "Bu profile bağlı katalog modeli yok.",
        valueTooLong: "Bir beden değeri 20 karakteri aşıyor; model etiketini kısalt (ör. \"Youth Sweat\")."
      },
      warn: {
        modelNoColors: "Bir modelde hiç renk seçili değil; o modelin tüm kombinasyonları kapalı olur.",
        noCosts: "Bir modelde beden maliyeti yok; kâr hesabı eksik kalır.",
        colorsDropped: "Bazı renkler 400 varyasyon sınırına sığmadı; en ortak renkler seçildi."
      },
      maxSize: "En büyük beden",
      allSizes: "Hepsi",
      dropped: "400 sınırına sığmadığı için {count} renk alınmadı (renk başına en fazla {limit}; en çok modelde olanlar seçildi):",
      layout: "Varyasyon düzeni",
      layouts: {
        combined: "Birleşik (T-shirt / S)",
        split: "Ayrı (Style × Size)"
      },
      layoutHint: {
        combined: "Tek Size listesi: her model yalnızca kendi bedenleriyle; aynı 400 sınırında daha çok renk.",
        split: "Style ve Size ayrı seçilir; bedenler birleşir, olmayanlar kapalı (daha az renk sığar)."
      }
    },
    sync: {
      title: "Katalog modelleri",
      hint: "Bu profil katalog modellerinden kuruldu. Modelde beden, renk, kombinasyon ya da maliyet değişince \"Modellerden güncelle\" ile profile aktar; fiyatlar korunur.",
      run: "Modellerden güncelle",
      previewHint: "Uygulanacak değişiklikler (yalnızca bu profil; ilanlar Etsy'ye ayrıca gönderilir):",
      none: "Değişiklik yok; profil modellerle aynı.",
      added: "{name} eklenecek: {list}",
      removed: "{name} çıkacak: {list}",
      closed: "{count} kombinasyon kapanacak",
      opened: "{count} kombinasyon açılacak",
      costs: "Maliyetler güncellenecek",
      apply: "Uygula",
      done: "Profil modellerden güncellendi.",
      linked: "{count} boş mockup profile bağlandı.",
      mediaTitle: "Model görselleri (chart'lar dahil)",
      mediaEmpty: "Bağlı modellerde henüz sabit görsel yok. Katalogdaki model sayfasından ekleyebilirsin.",
      mediaHint: "Taslak gönderiminde profil fotoğraflarından sonra eklenir. Bu profilde istemediklerinin işaretini kaldır."
    },
    mock: {
      title: "Boş mockuplar",
      matched: "Bu modele uyan {count} boş mockup var (renk + tür).",
      allGood: "hepsi tamam",
      noBox: "{count} mockupta baskı kutusu yok",
      missing: "Mockupu olmayan renkler: {list}",
      noBoxTitle: "{count} mockupta baskı kutusu yok",
      noBoxHint: "Baskı kutusu olmayan mockuplara tasarım yerleştirilemez. Boş mockuplar sayfasında kutuyu çiz.",
      missingTitle: "{count} rengin boş mockupu yok",
      cardBadge: "{count} uyarı",
      cardHint: "Baskı kutusu olmayan ya da mockupu eksik renkler var.",
      tableHint: "Her renk için boş mockup durumu (renk + tişört türü). Eksik satırdan Mockup şablonlarına o renk seçili gidilir.",
      noColors: "Bu modelde renk yok.",
      state: {
        all: "Hepsi",
        ready: "Hazır",
        noBox: "Baskı alanı yok",
        missing: "Mockup yok"
      },
      col: {
        color: "Renk",
        state: "Durum",
        mockups: "Kutulu / mockup"
      },
      action: {
        upload: "Mockup yükle",
        box: "Kutu çiz"
      },
      category: "Kategori",
      theme: "Tema",
      addNew: "+ Yeni",
      newPh: "Yeni değer, Enter"
    },
    age: {
      adult: "Yetişkin",
      youth: "Çocuk",
      baby: "Bebek"
    },
    gender: {
      Male: "Erkek",
      Female: "Kadın"
    },
    place: {
      front: "Göğüs",
      back: "Sırt",
      pocket: "Cep (sol göğüs)",
      collar: "Yaka / Ense",
      shoulder_right: "Sağ Omuz",
      shoulder_left: "Sol Omuz",
      sleeve: "Sağ Kol Dış",
      sleeve_right_inner: "Sağ Kol İç",
      sleeve_left_outer: "Sol Kol Dış",
      sleeve_left_inner: "Sol Kol İç"
    },
    angle: {
      front: "Ön",
      back: "Arka",
      right: "Sağ yan",
      left: "Sol yan",
      close_print: "Yakın çekim – Baskı",
      close_pocket: "Yakın çekim – Cep",
      close_neck: "Yakın çekim – Yaka",
      close_sleeve: "Yakın çekim – Kol",
      close_fabric: "Yakın çekim – Kumaş"
    },
    person: {
      label: "Kişi",
      none: "— (herkes)",
      dad: "Baba",
      mom: "Anne",
      girl: "Kız çocuk",
      boy: "Erkek çocuk",
      baby_girl: "Kız bebek",
      baby_boy: "Erkek bebek",
      man: "Erkek",
      woman: "Kadın",
      bride: "Gelin",
      maid_of_honor: "Baş nedime",
      bridesmaid: "Nedime",
      groom: "Damat",
      p1: "Kişi 1",
      p2: "Kişi 2",
      p3: "Kişi 3",
      p4: "Kişi 4",
      p5: "Kişi 5",
      p6: "Kişi 6",
      designLabel: "Kimin tasarımı",
      designHint: "Aile / çift / gelin / grup mockup'larında her kutu o kişinin tasarımını alır; boş = tek kişilik tasarım."
    }
  },
  studio: {
    noKey: "Gemini API anahtarı tanımlı değil. Vercel'de GEMINI_API_KEY ortam değişkenini ekleyip yeniden dağıtınca bu ekran çalışır (Ayarlar → Yapay zekâ).",
    noDrive: "Google Drive bağlı değil; üretilen görseller Drive'a kaydedilir. Ayarlar'dan bağla.",
    placement: {
      front: "Ön",
      back: "Arka",
      sleeve: "Kol",
      pocket: "Cep",
      neck: "Ense"
    },
    variant: {
      base: "Ana",
      dark: "Koyu mürekkep",
      light: "Açık mürekkep",
      neutral: "Nötr"
    },
    variantHint: {
      dark: "Açık renk tişörtler için; beyaz zeminde üretilir.",
      light: "Koyu renk tişörtler için; siyah zeminde üretilir.",
      neutral: "Hem açık hem koyu tişörtte okunur; macenta zeminde üretilir."
    },
    prompt: {
      subtitle: "Nişten tasarım prompt'u üret.",
      formTitle: "Prompt üret",
      formHint: "Metin modeli: {model}. Prompt başına maliyet çok düşüktür (10 prompt ≈ $0.004).",
      keyword: "Niş / arama ifadesi",
      keywordPh: "ör. teacher valentine, retro mama, dog dad",
      keywordRequired: "Bir niş ya da ifade yaz.",
      count: "Adet",
      spec: "Set / kişiselleştirme",
      noSpec: "Yok (tek tasarım)",
      styles: "Stiller (boş = model seçer)",
      audience: "Hedef kitle",
      includeText: "Tasarımda yazı olsun",
      textHintPh: "Yazı fikirleri (isteğe bağlı), ör. Teach Love Inspire",
      notes: "Notlar",
      notesPh: "ör. pastel renkler, kalp motifi, çocuk çizimi gibi",
      generate: "{count} prompt üret",
      addManual: "Elle prompt ekle",
      titlePh: "Başlık",
      manualPh: "Görsel prompt'u (İngilizce önerilir)",
      saveManual: "Prompt'u kaydet",
      created: "{count} prompt eklendi.",
      filter: {
        all: "Tümü",
        new: "Yeni",
        generated: "Üretildi"
      },
      selected: "{count} seçili",
      archive: "Arşivle",
      confirmDelete: "{count} prompt silinsin mi? Üretilmiş görseller silinmez.",
      toGenerate: "Seçilenlerle tasarım üret ({count})",
      empty: "Henüz prompt yok. Yukarıdaki Fikirler'den seçip üret ya da formdan tek niş için üret.",
      generated: "{count} görsel",
      text: "Yazı",
      textPh: "Tasarımdaki yazı (boş = yazısız)"
    },
    bulk: {
      title: "Fikirlerden prompt üret",
      perIdea: "Niş başına",
      run: "{count} prompt üret",
      done: "{count} prompt üretildi ({ideas} niş).",
      fromNiche: "Bu niş için prompt üret"
    },
    gen: {
      subtitle: "Prompt'lardan tasarım üret.",
      pickPrompts: "Prompt'lar",
      pickHint: "Üretilecek prompt'ları seç. Yeni prompt için:",
      selectNew: "Yenileri seç",
      options: "Üretim ayarları",
      model: "Görsel modeli",
      size: "Boyut",
      aspect: "Oran",
      variants: "Varyantlar",
      jobs: "{prompts} prompt → {images} görsel",
      estimate: "Tahmini maliyet: ${usd}",
      sizeFallback: "Bu model seçilen boyutu desteklemiyor; 1K kullanılacak.",
      spent: "Son 30 gün: ${usd} ({count} görsel)",
      run: "{count} görsel üret",
      stop: "Durdur",
      progress: "{done}/{total} bitti, {failed} hata",
      done: "{count} görsel üretildi.",
      note: "Görseller tek tek üretilir (4K bir görsel 30-90 sn sürebilir). Sayfayı kapatma. Baskı için 2K ya da 4K önerilir.",
      recent: "Son üretilenler",
      noImages: "Henüz görsel yok.",
      failed: "Üretilemedi",
      confirmDelete: "{count} görsel silinsin mi? Drive dosyaları çöpe taşınır.",
      personalHint: "kişiselleştirmeli: yazı alanı boş bırakılır",
      openEditor: "Düzenleyicide aç"
    },
    clean: {
      subtitle: "Zemini kaldır, temizle, kırp.",
      settings: "Temizlik ayarları",
      settingsHint: "Zemin rengi varyanttan bilinir (beyaz / siyah / macenta). Önce bir görselde Önizle ile dene.",
      tolerance: "Zemin toleransı",
      feather: "Yumuşak kenar",
      specks: "Leke silme (en küçük adacık)",
      off: "Kapalı",
      speckPx: "{px} pikselden küçük lekeler",
      outerOnly: "Yalnızca dış zemin",
      outerOnlyHint: "Tasarımın içindeki zemin rengini (ör. beyaz harf içleri) korur.",
      trim: "Boşluğu kırp",
      skipKey: "Zemini kaldırma (görsel zaten şeffaf)",
      preview: "Önizle",
      previewing: "Önizleme hazırlanıyor…",
      previewTitle: "Önizleme (açık ve koyu zeminde)",
      report: "{w} × {h} px · {specks} leke silindi",
      actions: "İşlemler",
      working: "İşleniyor {done}/{total}…",
      zip: "Temizle ve ZIP indir ({count})",
      section: "Bölüm",
      noSections: "Önce bir bölüm oluştur.",
      export: "Temizle ve bölüme aktar ({count})",
      exportHint: "Her prompt bir SKU olur; varyantlar o SKU'nun tasarımları (mürekkep tonuyla). Sonra Liste üret'te mockup ve ilan oluşturulur.",
      exporting: "Aktarılıyor {done}/{total}…",
      exportedOk: "{count} SKU bölüme aktarıldı.",
      exported: "Aktarıldı",
      showExported: "Aktarılanları da göster",
      empty: "Temizlenecek görsel yok. Önce Tasarım üret'te görsel üret.",
      api: "Harici arka plan kaldırma",
      apiNone: "API anahtarı yok (REMOVE_BG_API_KEY ya da PHOTOROOM_API_KEY). Yerel temizlik çoğu düz zemin için yeterlidir; fiyatlar API fiyatları sayfasında.",
      apiRun: "{provider} ile kaldır ({count})"
    },
    spec: {
      subtitle: "Çok parçalı ve kişiselleştirilebilir tasarımlar.",
      new: "Yeni tanım",
      empty: "Henüz tanım yok.",
      hint: "Parçalar her tasarım için ayrı prompt olur; alanlar alıcının dolduracağı yerlerdir.",
      name: "Ad",
      namePh: "ör. Aile buluşması ön+arka, İsimli öğretmen tişörtü",
      kindLabel: "Tür",
      kind: {
        single: "Tek tasarım",
        multi: "Çoklu (set)",
        personal: "Kişiselleştirilebilir"
      },
      parts: "Parçalar (yerleşim)",
      partsHint: "Ör. Ön: küçük cep logosu, Arka: büyük ana tasarım, Kol: yıl.",
      addPart: "Parça ekle",
      partNotePh: "Bu parçada ne olsun?",
      fields: "Kişiselleştirme alanları",
      fieldsHint: "Alıcının yazacağı bilgiler. Tasarımda her alan sabit bir yer tutucu olarak yazılır (NAME, YEAR, CUSTOM TEXT…); baskıdan önce sen alıcının bilgisiyle değiştirirsin.",
      addField: "Alan ekle",
      fieldLabel: "Alan (ör. İsim)",
      fieldExample: "Örnek (ör. Emma)",
      fieldMax: "En fazla karakter",
      required: "Zorunlu",
      promptNotes: "Prompt notları",
      promptNotesPh: "ör. yazı alanı göğüste ortalı, el yazısı font, yıl kolda",
      instructions: "Alıcı talimatı (Etsy kişiselleştirme)",
      instructionsHint: "Etsy en fazla 1024 karakter kabul eder. Profilin kişiselleştirme sorusuna yapıştırabilirsin.",
      autoInstructions: "Alanlardan otomatik oluştur",
      copy: "Kopyala",
      copied: "Kopyalandı",
      saved: "Tanım kaydedildi",
      confirmDelete: "\"{name}\" tanımı silinsin mi? Prompt'lar silinmez.",
      toPrompts: "Bu tanımla prompt üret",
      promptCount: "{count} prompt",
      needFields: "Kişiselleştirme için en az bir alan ekle",
      placeholder: "Yer tutucu",
      placeholderHint: "Tasarımda aynen yazılacak sabit metin (büyük harf), ör. NAME",
      presets: "Hızlı alan:",
      samples: "Örnek değer setleri",
      sampleCount: "Kaç örnek",
      autoSamples: "Otomatik doldur",
      addSample: "Örnek ekle",
      samplesHint: "Örnek değerler ({placeholders}) düzenleyicide ilan ve mockup görselleri için kullanılır; yeniden görsel üretimi gerekmez, ücretsizdir.",
      samplesCost: "{count} örnek set; her biri düzenleyicide anında görsele dönüşür ($0)."
    },
    price: {
      geminiOn: "Bağlı (GEMINI_API_KEY var)",
      geminiOff: "Anahtar yok"
    },
    settings: {
      tab: "Yapay zekâ",
      title: "Tasarım stüdyosu (Gemini)",
      hint: "Prompt üretimi ve tasarım üretimi için model seçimi. API anahtarı sunucuda ortam değişkeninde durur, buraya yazılmaz.",
      step1: "aistudio.google.com üzerinden bir Gemini API anahtarı oluştur (faturalandırma açık olmalı; görsel modellerinin ücretsiz kotası yok).",
      step2: "Vercel → Project → Settings → Environment Variables: GEMINI_API_KEY ekle (Production ve Development).",
      step3: "Yeniden dağıt (Redeploy). İsteğe bağlı: REMOVE_BG_API_KEY ya da PHOTOROOM_API_KEY.",
      textModel: "Metin modeli (prompt)",
      imageModel: "Görsel modeli",
      custom: "Başka model kimliği…",
      bgApis: "Harici arka plan API'leri",
      bgOn: "Etkin: {list}",
      bgOff: "Yok — yerel temizlik kullanılır."
    },
    err: {
      api: "Gemini isteği başarısız.",
      auth: "Gemini anahtarı geçersiz ya da yetkisiz.",
      rate: "Gemini hız sınırı aşıldı; biraz sonra tekrar dene.",
      model: "Model bulunamadı ya da desteklenmiyor.",
      network: "Gemini'ye bağlanılamadı.",
      blocked: "İstek güvenlik filtresine takıldı.",
      empty: "Gemini boş yanıt döndü.",
      noImage: "Gemini görsel döndürmedi.",
      noKey: "GEMINI_API_KEY tanımlı değil.",
      noPrompts: "Yanıttan prompt çıkarılamadı; tekrar dene.",
      notFound: "Kayıt bulunamadı.",
      promptShort: "Prompt en az 10 karakter olmalı.",
      name: "Ad gerekli.",
      nameTaken: "\"{name}\" zaten var.",
      drive: "Google Drive bağlı değil.",
      invalid: "Geçersiz istek."
    },
    tpl: {
      subtitle: "Düzenlenebilir yazılı şablonlar.",
      newTitle: "Yeni şablon",
      newHint: "Görseli üretilmiş bir prompt seç. Varyant görselleri (açık, koyu, nötr), setin alanları ve örnekleri alınır; Gemini resme bakıp yazı yerleşimi önerir (≈$0).",
      noPrompts: "Henüz görseli olan prompt yok.",
      create: "Şablon oluştur",
      starHint: "★ = kişiselleştirmeli set ile üretilmiş prompt. Parantezde varyant sayısı.",
      empty: "Henüz şablon yok.",
      confirmDelete: "\"{name}\" şablonu silinsin mi? Görseller silinmez.",
      noAiLayout: "Yapay zekâ yerleşimi yapılamadı (anahtar yok ya da hata); varsayılan yerleşim kullanıldı.",
      back: "Şablonlar",
      unsaved: "Kaydedilmedi",
      saved: "Şablon kaydedildi",
      suggest: "Yapay zekâ yerleşimi öner",
      suggestConfirm: "Kaydedilmemiş değişiklikler var. Yazı katmanları yapay zekâ önerisiyle değiştirilecek; devam edilsin mi?",
      suggested: "{count} yazı katmanı önerildi.",
      layers: "Katmanlar",
      artwork: "Resim",
      addField: "Alan ekle",
      addText: "Sabit yazı ekle",
      newText: "Yazı",
      removeBg: "Zemini kaldır",
      showShirt: "Tişört renginde önizle",
      previewValues: "Önizleme:",
      pickSample: "Örnek seç…",
      noVariantImage: "Bu varyantın görseli yok.",
      canvasHint: "Katmanları sürükle, köşelerden büyüt, üstteki tutamaçla döndür. Ctrl+S kaydeder. Ekrandaki görünüm baskı dosyasıyla aynıdır.",
      textProps: "Yazı",
      pickLayer: "Özellikler",
      pickLayerHint: "Tuvalde ya da listede bir katman seç.",
      centerX: "Yatayda ortala",
      centerY: "Dikeyde ortala",
      forward: "Öne getir",
      backward: "Arkaya gönder",
      font: "Font",
      uploadFont: "Font yükle",
      uploadingFont: "Font yükleniyor…",
      fontNamePrompt: "Font adı (listede böyle görünecek):",
      fontAdded: "Font eklendi: {name}",
      deleteFontConfirm: "\"{name}\" fontu silinsin mi? Bu fontu kullanan şablonlar varsayılan fonta döner.",
      size: "Boyut (px)",
      angle: "Açı",
      spacing: "Harf aralığı",
      lineHeight: "Satır yüksekliği",
      curve: "Kavis",
      curveWidth: "Kavis genişliği (px)",
      fill: "Renk (varyant başına)",
      colorToAll: "Bu rengi tüm varyantlara uygula",
      stroke: "Kontur",
      strokeWidth: "Kontur kalınlığı",
      strokeColor: "Kontur rengi",
      shadow: "Gölge",
      blur: "Bulanıklık",
      shadowColor: "Gölge rengi",
      width: "Genişlik (px)",
      opacity: "Opaklık",
      tabs: {
        samples: "Örnekler ve ilan",
        order: "Sipariş dosyası",
        bulk: "Toplu sipariş",
        etsy: "Etsy talimatı",
        copy: "Kopyala"
      },
      outVariants: "Varyantlar:",
      samplesHint: "Örnek isimlerle ilan ve mockup görselleri. Her örnek × seçili varyant bir PNG olur (4500×5400, 300 ppi, şeffaf).",
      addCurrent: "Önizleme değerlerini ekle",
      downloadSamples: "Örnekleri indir ({count})",
      exportSection: "Bölüme SKU olarak aktar ({count})",
      exportHint: "İlk örnekle her varyant bir tasarım olur; Liste üret'te mockup ve ilan oluşturulur.",
      exported: "SKU oluşturuldu: {code}",
      orderHint: "Alıcının yazdığı bilgileri gir; seçili varyantlar için baskı dosyası iner.",
      previewOrder: "Tuvalde göster",
      downloadOrder: "Baskı dosyasını indir",
      tooLong: "Sınırı aşan alan: {fields}",
      bulkHint: "Her satır bir sipariş; değerleri virgül, sekme ya da ; ile şu sırada yaz: {fields}.",
      bulkCount: "{rows} sipariş → {files} dosya",
      downloadBulk: "Hepsini ZIP indir",
      copyHint: "Bu yazı düzenini başka bir tasarıma (başka prompt'un görselleri) kopyala ya da aynı tasarımda yeni bir kopya aç.",
      copySame: "Aynı tasarım (kopya)",
      copyRun: "Kopyala ve aç",
      err: {
        noImages: "Bu prompt'un üretilmiş görseli yok.",
        noLayout: "Yapay zekâ yerleşim önerisi okunamadı; tekrar dene.",
        fontName: "Font adı gerekli.",
        fontType: "Yalnızca .ttf, .otf, .woff, .woff2 yüklenebilir.",
        fontSize: "Font dosyası en fazla 3 MB olabilir."
      }
    },
    ideas: {
      hint: "Niş takvimi (+) ve Niş bulucudan (Fikirlere ekle) eklediğin fikirler. Seçip fikir başına adet ver; aşağıdaki formun stil, kitle, yazı, not ve set ayarları hepsine uygulanır. Bir fikrin adına tıklarsan forma yazılır.",
      newPh: "Yeni fikir, ör. retro teacher shirt",
      add: "Fikir ekle",
      open: "Açık olanlar (fikir + tasarımda)",
      anySeason: "Tüm sezonlar",
      toForm: "Forma yaz (tek niş için üret)",
      promptCount: "Bu fikirden {count} prompt üretildi",
      run: "Seçilenlerden {count} prompt üret ({ideas} fikir)",
      runHint: "Her fikir ayrı bir Gemini çağrısıdır. Prompt üretilen fikrin durumu \"Fikir\" ise \"Tasarlanıyor\" olur.",
      capped: "Bir seferde en fazla {max} fikir."
    }
  },
  colorsPage: {
    view: "Görünüm",
    cards: "Kart",
    table: "Tablo",
    bulk: {
      open: "Toplu ekle",
      title: "Toplu renk ekle",
      hint: "Satır başına bir renk: Ad, #renk kodu, light/dark (açık/koyu zemin). Kod ve ton isteğe bağlı; ton yazılmazsa koddan tahmin edilir. Var olan adlar atlanır.",
      summary: "{fresh} yeni · {existing} zaten var · {invalid} geçersiz",
      invalid: "Geçersiz satırlar: {list}",
      add: "{count} rengi ekle",
      done: "{added} renk eklendi, {skipped} zaten vardı.",
      overLimit: "Renk sınırı doldu; {count} renk eklenmedi.",
      light: "açık",
      dark: "koyu"
    }
  },
  costs: {
    title: "Genel ürün maliyetleri",
    hint: "Her satılan ürüne eklenen sabit giderler (USD). Boş ürünün kendisi Katalog'da modelde, beden başına girilir. Kâr hesabı: satış − Etsy ücretleri − boş ürün − bunlar − Ads.",
    print: "Baskı (DTF/DTG)",
    packaging: "Ambalaj",
    shipping: "Kargo etiketi",
    other: "Diğer",
    saved: "Maliyetler kaydedildi.",
    total: "Kalem başına toplam: {total}"
  },
  sales2: {
    title: "Satışlar",
    subtitle: "Siparişler, ücretler, maliyet ve kâr.",
    synced: "{orders} sipariş okundu.",
    lastSync: "Son güncelleme: {at}",
    neverSynced: "Henüz okunmadı",
    firstSync: "Henüz sipariş yok. Üst çubuktaki Senkronlar düğmesinden Satışlar → Çalıştır ile son 1 yılın siparişlerini oku (birkaç dakika sürebilir). Sonra her gece kendiliğinden güncellenir.",
    preset: {
      "7": "7 gün",
      "30": "30 gün",
      "90": "90 gün",
      month: "Bu ay",
      lastMonth: "Geçen ay",
      year: "Bu yıl"
    },
    from: "Başlangıç",
    to: "Bitiş",
    apply: "Uygula",
    kpi: {
      revenue: "Ciro",
      fees: "Etsy ücretleri",
      cost: "Ürün maliyeti",
      ads: "Etsy Ads",
      profit: "Net kâr",
      margin: "Kâr marjı",
      orders: "Sipariş / adet"
    },
    chart: "Günlük ciro ve kâr",
    tabs: {
      listings: "İlanlar",
      style: "Model (Style)",
      size: "Beden",
      color: "Renk"
    },
    col: {
      listing: "İlan",
      value: "Değer",
      units: "Adet"
    },
    empty: "Bu dönemde satış yok.",
    unknownCost: "{count} adet maliyetsiz",
    unknownCostHint: "Bu satışların maliyeti bulunamadı (ilan profile bağlı değil ya da profilde/modelde maliyet yok); kâr olduğundan yüksek görünür.",
    unknownCostTotal: "{count} adedin maliyeti bilinmiyor; net kâr olduğundan yüksek görünebilir. Profillere ya da katalog modellerine maliyet gir.",
    err: {
      failed: "Etsy'den okunamadı"
    },
    ads: {
      cardTitle: "Etsy Ads tabloları",
      cardHint: "Etsy API ilan bazında Ads harcaması vermiyor. Etsy → Marketing → Etsy Ads'teki ilan tablosunu bir dönem için kopyalayıp yapıştır; harcama ilanlara eşlenir ve dönem raporlarına orantılı yansır.",
      paste: "Ads tablosu yapıştır",
      none: "Henüz Ads tablosu yok.",
      title: "Etsy Ads tablosu",
      hint: "Etsy Ads panelinde tarih aralığını seç, ilan tablosunu başlık satırıyla birlikte kopyala (ya da CSV indir) ve buraya yapıştır. Aynı dönem tekrar eklenirse eskisinin yerine geçer.",
      placeholder: "Listing\tViews\tClicks\tOrders\tRevenue\tSpend\n…",
      preview: "Önizle",
      save: "{count} satırı kaydet",
      saved: "{rows} satır kaydedildi ({matched} ilanla eşleşti).",
      clicks: "Tıklama",
      spend: "Harcama",
      revenue: "Ads geliri",
      match: "İlan",
      unmatched: "eşleşmedi",
      importLine: "{rows} satır · {matched} eşleşti · {spend}",
      confirmDelete: "Bu dönemin Ads tablosu silinsin mi?",
      err: {
        empty: "Tablo boş ya da tek satır.",
        noHeader: "Başlık satırı bulunamadı: tabloyu \"Listing\" ve \"Spend\" (ya da İlan / Harcama) kolonlarıyla birlikte kopyala.",
        noRows: "Satır bulunamadı."
      }
    }
  },
  syncPanel: {
    aria: "Senkronlar",
    title: "Senkronlar",
    description: "Tüm senkronların durumu.",
    openSettings: "Ayarlar'da aç",
    run: "Çalıştır",
    check: "Kontrol et",
    checkAll: "Hepsini kontrol et",
    safety: "Etsy'den yalnızca okunur; Drive'da hiçbir şey silinmez.",
    nightly: "gece",
    nightlyLast: "Son gece kontrolü {time}",
    cronMissing: "CRON_SECRET tanımlı değil, gece kontrolü çalışmaz.",
    listingsDone: "İlanlar okundu: {created} yeni, {updated} güncellendi.",
    status: {
      ok: "Tamam",
      issues: "Dikkat",
      error: "Hata",
      skipped: "Atlandı",
      never: "Hiç çalışmadı"
    },
    items: {
      listings: {
        name: "İlanlar",
        desc: "Etsy'deki ilanları uygulamaya çeker (yalnızca okur)."
      },
      sales: {
        name: "Satışlar",
        desc: "Etsy siparişlerini okur; her gece kendiliğinden de çalışır."
      },
      "sections-etsy": {
        name: "Bölümler",
        desc: "Etsy mağaza bölümlerini uygulamadakilerle karşılaştırır."
      },
      "etsy-refs": {
        name: "Kargo ve iade",
        desc: "Profillerdeki kargo, iade ve hazırlık ayarları Etsy'de hâlâ var mı."
      },
      "drive-folders": {
        name: "Drive klasörleri",
        desc: "Bölüm, profil ve SKU klasörleri Drive'da yerinde mi."
      },
      "profile-blank-mockups": {
        name: "Mockup şablonları",
        desc: "Boş mockup dosyaları Drive'da yerinde mi, adları doğru mu."
      },
      "profile-media": {
        name: "Profil fotoğrafları",
        desc: "Profillerin sabit fotoğraf ve videoları Drive'da yerinde mi."
      },
      designs: {
        name: "Tasarım dosyaları",
        desc: "SKU tasarım dosyaları Drive'da yerinde mi, adları doğru mu."
      },
      "generated-mockups": {
        name: "Üretilen mockuplar",
        desc: "Üretilmiş mockup görselleri Drive'da hâlâ var mı."
      }
    }
  },
  drv: {
    open: "Aç",
    path: "Klasör yolu",
    home: "Ana klasör",
    search: "Drive'da ara",
    searchResults: "\"{q}\" araması",
    clear: "Temizle",
    empty: "Bu klasör boş.",
    truncated: "İlk 500 öğe gösteriliyor; aramayı daralt.",
    google: "Burada yok mu? Google'dan seç",
    selected: "{count} seçili",
    pick: "Seç",
    pickFolder: "Klasörü seç",
    pickThisFolder: "Bu klasörü seç",
    needFull: "Şu an yalnızca uygulamanın klasörleri görünüyor. Tüm Drive'ı görmek için Drive'ı bir kez yeniden bağla.",
    reconnect: "Ayarlar → Google Drive",
    scope: {
      my: "Drive'ım",
      shared: "Benimle paylaşılanlar",
      app: "Uygulama klasörü"
    }
  },
  lt: {
    add: "Ekle",
    addPh: "Yazın, Ekle'ye ya da Enter'a basın",
    empty: "Henüz bir şey eklenmedi.",
    tooLong: "En fazla {max} karakter.",
    duplicate: "\"{value}\" zaten listede.",
    limit: "En fazla {max} tane eklenebilir.",
    valueAria: "{n}. değer",
    up: "Yukarı taşı",
    down: "Aşağı taşı",
    remove: "{value} sil"
  },
  scope: {
    category: "Tür",
    brand: "Marka",
    all: "Tüm türler",
    allBrands: "Tüm markalar",
    hint: "Profiller, renkler ve mockup şablonları bu tür / marka altında çalışır.",
    loading: "Güncelleniyor…"
  },
  nichePulse: {
    failed: "Kaynağa ulaşılamadı; biraz sonra yeniden deneyin.",
    refresh: "Yenile",
    loading: "Yükleniyor…",
    empty: "Sonuç yok.",
    searchEtsy: "Etsy'de ara",
    analyze: "Arama çubuğunu analiz et",
    tabs: {
      trends: "Trendler",
      news: "Haberler",
      bar: "Arama çubuğu"
    },
    trends: {
      title: "ABD'de bugün yükselen aramalar",
      hint: "Google Trends günlük trendleri (ABD) ve ilgili haberler. Bir trendi Etsy'de arayın ya da alıcıların o konuda neler yazdığına bakın.",
      traffic: "{n} arama"
    },
    news: {
      title: "Haberler",
      hint: "ABD haberleri (Google News). Konuyu yazın ya da hazır konulardan seçin; gündemden niş çıkarın.",
      go: "Haberleri getir"
    },
    bar: {
      title: "Arama çubuğu analizi: alıcılar neler yazıyor?",
      hint: "\"etsy <kelime>\" ve a–z devamları için arama önerileri toplanır: en çok yazılan ifadeler, kim aradığı (anne, öğretmen, çocuk…), hangi ürün ve hangi ek sözcükler. Etsy kendi öneri listesini dışarıya kapattığı için Google'ın Etsy aramaları kullanılır.",
      busy: "28 öneri listesi toplanıyor…",
      phrases: "Yazılan ifadeler ({count})",
      hitsTitle: "Kaç öneri listesinde çıktı",
      audiences: "Kim arıyor",
      products: "Hangi ürün",
      modifiers: "Ek sözcükler (nişler)"
    }
  },
  ideasPage: {
    title: "Fikirler",
    subtitle: "Niş bulucudan ve takvimden eklenen tüm fikirler aşamalarına göre: yeni fikirler, prompt'u oluşturulanlar ve görseli oluşturulanlar.",
    emptyTitle: "Henüz fikir yok",
    emptyHint: "Niş bulucuda bir aramayı ya da takvimdeki bir niş sözcüğünü fikir olarak ekleyin; burada toplanır.",
    toNiche: "Niş bulucuya git",
    none: "Bu aşamada fikir yok.",
    stages: {
      new: "Yeni fikirler",
      prompt: "Prompt oluşturulan",
      image: "Görsel oluşturulan"
    },
    hints: {
      new: "Henüz prompt'u yok. Prompt üreticide bu fikirden prompt oluşturun.",
      prompt: "Prompt'u hazır, görseli henüz üretilmedi. Tasarım üret ile görsele geçin.",
      image: "Görseli üretilmiş fikirler; temizleyip bölüme aktarabilirsiniz."
    },
    promptCount: "{count} prompt",
    imageCount: "{count} görsel",
    actions: {
      niche: "Niş analizi",
      prompt: "Prompt oluştur",
      generate: "Görsel üret"
    }
  },
  badges: {
    tab: "Mockup etiketleri",
    title: "Mockup etiketleri",
    enabled: "Etiketleri ekle",
    hint: "Üretilen mockup'ların üstüne renk adı ve \"Made in USA\", \"Fast Shipping\" gibi kısa yazılar eklenir. Yazılar Etsy alıcısı için İngilizce yazılmalı. Renk chart'ı mockup'larında renk adı yazılmaz.",
    showColor: "Renk adını yaz",
    colorPosition: "Renk adının yeri",
    texts: "Yazılar (en fazla 4)",
    textsPosition: "Yazıların yeri",
    theme: "Görünüm",
    themes: {
      dark: "Koyu",
      light: "Açık",
      accent: "Renkli"
    },
    accent: "Etiket rengi",
    size: "Boyut",
    save: "Kaydet",
    saved: "Mockup etiketleri kaydedildi; sonraki üretimlerde eklenecek.",
    preview: "Önizleme (örnek renk: Pepper)",
    off: "Kapalı: mockup'lara etiket eklenmez. Önizleme açık hâlini gösterir.",
    pos: {
      "top-left": "Sol üst",
      "top-right": "Sağ üst",
      "bottom-left": "Sol alt",
      "bottom-right": "Sağ alt",
      bottom: "Alt orta"
    }
  }
} as const;
