import type { FlowParts } from "./types";

export const flowPartsDe: FlowParts = {
  defsync: {
    label: "Beim Speichern auch auf die Entwürfe und Profile der App anwenden (abgleichen)",
    hint: "ENTWURFS-Angebote, die die App an Etsy gesendet hat oder senden wird, und alle Profile werden mit diesen Werten aktualisiert; alte Werte im Etsy-Entwurf werden beim nächsten Senden ersetzt. Aus dem Shop importierte und aktive Angebote bleiben unberührt.",
    applied: "Gespeichert und abgeglichen: {listings} Entwürfe, {profiles} Profile ({dirty} Entwürfe werden beim nächsten Senden auf Etsy aktualisiert)."
  },
  droots: {
    title: "Funktionsordner",
    intro: "Jede Katalog-Hauptkategorie (z. B. Bekleidung) bekommt unter dem Hauptordner einen eigenen Ordner; Profile, Mockup-Vorlagen, Katalogbilder und Designs werden dort gespeichert. Backups und das Design-Studio bleiben im Hauptordner. Pro Funktion kannst du einen anderen Ordner wählen.",
    kinds: {
      designs: "Designs (Bereiche)",
      profiles: "Profile",
      mockupLibrary: "Mockup-Vorlagen",
      backups: "Sicherungen",
      studio: "Designstudio",
      catalog: "Katalogbilder"
    },
    designsHint: "Hauptordner: oben mit \"Ordner wählen\" ändern",
    default: "Standard: {root} / {name}",
    pick: "Ordner wählen",
    pickTitle: "Ordner für {kind} wählen",
    useDefault: "Standard verwenden",
    dialogTitle: "Ordner ändern",
    dialogBody: "{kind} wird ab jetzt im Ordner \"{name}\" gespeichert.",
    moveLabel: "Vorhandene Dateien/Ordner in diesen Ordner verschieben",
    moveHint: "Bei Profilen wird jeder Profilordner verschoben, bei Mockup-Vorlagen jede Datei. Nichts wird gelöscht; ohne Haken bleiben alte Elemente, wo sie sind.",
    set: "Ordner festgelegt: {name} ({moved} Elemente verschoben)",
    failed: "{count} Elemente konnten nicht verschoben werden; unter Zustand und Sync erneut versuchen.",
    reset: "Zurück zum Standardordner",
    categoryPh: "‹Hauptkategorie›",
    sectionPh: "‹Bereich›"
  },
  notify: {
    title: "Benachrichtigungen",
    description: "Einrichtungsschritte und letzte Ereignisse",
    aria: "Benachrichtigungen",
    ariaCount: "Benachrichtigungen ({count} neu oder fehlend)",
    tabs: {
      notifications: "Benachrichtigungen",
      setup: "Einrichtung"
    },
    loading: "Wird geladen…",
    empty: "Noch keine Benachrichtigungen. Neue Bestellungen, Sync-Ergebnisse und Fehler erscheinen hier.",
    readAll: "Alle als gelesen markieren",
    clear: "Leeren",
    optional: "(optional)",
    setupProgress: "{done}/{total} Schritte erledigt",
    kinds: {
      sale: {
        title: "Neue Bestellung {total}",
        body: "{items} Artikel · {title}"
      },
      listingsNew: {
        title: "{count} neue Angebote von Etsy",
        body: "Neue Angebote im Shop gefunden und importiert (nur lesen)."
      },
      listingsChanged: {
        title: "{count} Angebote auf Etsy geändert",
        body: "Die Änderungen wurden in die App übernommen."
      },
      listingsMissing: {
        title: "{count} Angebote auf Etsy nicht gefunden",
        body: "Evtl. gelöscht oder abgelaufen; unter Zustand und Sync prüfen."
      },
      pushFailed: {
        title: "Senden an Etsy fehlgeschlagen: {name}",
        body: "{error}"
      },
      syncIssues: {
        title: "Sync-Prüfung: {issues} Probleme, {errors} Fehler",
        body: "Nächtliche Prüfung; unter Zustand und Sync abgleichen."
      },
      backupFailed: {
        title: "Drive-Sicherung fehlgeschlagen",
        body: "{message}"
      },
      draftsSent: {
        title: "{count} Entwürfe an Etsy gesendet",
        body: "Aus dem Ablauf Angebote erstellen; vor dem Veröffentlichen auf Etsy prüfen."
      }
    },
    setup: {
      etsyConnected: {
        title: "Etsy-Shop verbinden",
        hint: "Einstellungen → Etsy-Verbindung. Nötig zum Lesen von Angeboten und Senden von Entwürfen."
      },
      driveConnected: {
        title: "Google Drive verbinden",
        hint: "Designs, Mockups und Sicherungen liegen in Drive."
      },
      driveRoot: {
        title: "Drive-Hauptordner wählen",
        hint: "Stammordner für Designs (Bereiche)."
      },
      pickerConfigured: {
        title: "Drive-Ordnerauswahl einrichten",
        hint: "Picker-API-Schlüssel, um Ordner aus Drive zu wählen."
      },
      cronSecret: {
        title: "CRON_SECRET für nächtliche Aufgaben setzen",
        hint: "Nächtliche Sync-Prüfung, Bestellhinweise und Bereinigung laufen damit."
      },
      shipping: {
        title: "Standard-Versandprofil",
        hint: "Einstellungen → Standard-Angebotseinstellungen."
      },
      returnPolicy: {
        title: "Standard-Rückgaberichtlinie",
        hint: "Einstellungen → Standard-Angebotseinstellungen."
      },
      readiness: {
        title: "Standard-Bearbeitungszeit",
        hint: "Einstellungen → Standard-Angebotseinstellungen (Processing-Profil)."
      },
      taxonomy: {
        title: "Standard-Etsy-Kategorie",
        hint: "Einstellungen → Standard-Angebotseinstellungen."
      },
      section: {
        title: "Ersten Bereich anlegen",
        hint: "Designs werden in Bereiche (Drive-Ordner) hochgeladen."
      },
      profile: {
        title: "Mindestens ein aktives Profil",
        hint: "Profil = Produkt, Größen, Farben, Preis; Angebote entstehen aus Profilen."
      },
      mockupTemplate: {
        title: "Mockup-Vorlage hochladen",
        hint: "Ein leeres Produktfoto pro Farbe; die Mockup-Erstellung nutzt sie."
      },
      catalogColors: {
        title: "Modellfarben im Katalog hinzufügen",
        hint: "Füge den genutzten Modellen ihre Farben hinzu; Profil- und Vorlagenfarben entstehen daraus."
      }
    }
  },
  gen: {
    stepPick: "Designs wählen",
    subtitle: "Bereich wählen und Angebote aus Designs erstellen.",
    search: "Bereiche suchen",
    onlyUnlisted: "Nur ohne Angebot ({count})",
    summary: "{sections} Bereiche mit Designs · {unlisted} Designs ohne Angebot",
    uploadNew: "Neue Designs hochladen",
    driveMissing: "Google Drive ist nicht verbunden; für Vorschauen und Mockups in den Einstellungen verbinden.",
    noSections: "Noch keine Bereiche. Lade zuerst deine Designs hoch.",
    noMatch: "Keine Bereiche passen zur Suche.",
    ready: "{count} Designs",
    unlisted: "{count} ohne Angebot",
    allListed: "Alle gelistet",
    emptySection: "Keine Designs · zum Hochladen klicken",
    openUnlisted: "Öffnet mit den Designs ohne Angebot ausgewählt.",
    openAll: "Alle Designs sind gelistet; du kannst sie trotzdem mit neuen Profilen listen.",
    autoTitle: "Automatischer Titel und Tags",
    autoHint: "Aus dem Bereichsnamen wird eine Suchphrase gebildet; die meistgenutzten Tags und Titelphrasen dieser Nische auf Etsy (Nischenfinder, nur lesen) und deine Tag-Bibliothek werden kombiniert. Keine KI; du kannst das Ergebnis bearbeiten, ohne Speichern ändert sich nichts.",
    autoRunAll: "Für alle finden ({count})",
    autoRunSelected: "Für Auswahl finden ({count})",
    autoTagsOnly: "Nur Tags ergänzen",
    autoApplied: "Titel und Tags für {count} Angebote vorgeschlagen; prüfen und speichern.",
    autoDone: "{count} Angebote ausgefüllt ({etsy} mit Etsy-Konkurrenzdaten).",
    autoLibraryOnly: "Etsy-Suche nicht möglich; nur Bereichsname und Tag-Bibliothek verwendet.",
    autoFailed: "Automatische Titel/Tags konnten nicht gefunden werden.",
    saveSend: "Speichern und Entwürfe an Etsy senden",
    uploadPageHint: "Lade deine Druckdateien hoch; sie werden zu SKUs gruppiert und gehen direkt zu Google Drive. Mockups und Angebote entstehen im Ablauf Angebote erstellen."
  },
  ctlg: {
    title: "Katalog",
    subtitle: "Was du verkaufst: Art, Marke, Modell.",
    noColors: "Keine Farben",
    filters: {
      search: "Modell suchen"
    },
    cats: {
      newLabel: "Neue Hauptart",
      newPlaceholder: "z. B. Bekleidung, DTF Gang Sheet, Schmuck",
      add: "Hauptart hinzufügen",
      empty: "Der Katalog ist leer. Füge oben deine erste Hauptart hinzu (z. B. Bekleidung) und öffne sie, um Marken und Modelle hinzuzufügen.",
      counts: "{brands} Marken · {models} Modelle",
      added: "Hauptart hinzugefügt: {name}",
      rename: "{name} umbenennen",
      delete: "Hauptart {name} löschen",
      confirmDelete: "Hauptart „{name}“ löschen? Ihre {brands} Marken und {models} Modelle werden ebenfalls gelöscht (die gemeinsame Farbliste bleibt). Profile mit diesen Modellen verlieren die Modellzuordnung. Nicht rückgängig zu machen.",
      deleted: "Hauptart gelöscht: {name}"
    },
    brands: {
      newLabel: "Neue Marke",
      newPlaceholder: "z. B. Comfort Colors, Gildan, Bella+Canvas",
      add: "Marke hinzufügen",
      added: "Marke hinzugefügt: {name}",
      empty: "In dieser Hauptart gibt es noch keine Marken. Oben hinzufügen.",
      rename: "{name} umbenennen",
      delete: "Marke {name} löschen",
      confirmDelete: "Marke „{name}“ löschen? Ihre {models} Modelle werden ebenfalls gelöscht (die gemeinsame Farbliste bleibt). Nicht rückgängig zu machen.",
      deleted: "Marke gelöscht: {name}",
      counts: "{models} Modelle"
    },
    model: {
      add: "Modell hinzufügen",
      empty: "Keine Modelle in dieser Marke.",
      addTitle: "Neues Modell für {brand}",
      editTitle: "Modell bearbeiten",
      hint: "Nur der Name ist Pflicht. Größen einzeln in die Tabelle eintragen (oder Vorlagen); Maßtabelle und Kosten öffnen sich, sobald Größen da sind. Farben kommen aus der gemeinsamen Liste.",
      code: "Modellcode",
      name: "Modellname",
      namePh: "z. B. Heavyweight Adult Tee",
      kind: "Art",
      kindPh: "z. B. Kurzarm-T-Shirt",
      audience: "Geschlecht",
      audiencePh: "z. B. Women",
      sizes: "Größen / Maße",
      sizesHint: "{count} Größen",
      chart: "Maßtabelle (optional; je Zeile: Größe Breite Länge Ärmel, Zoll)",
      chartHint: "{ok}/{total} Zeilen gelesen",
      care: "Pflege",
      notes: "Notizen",
      create: "Modell hinzufügen",
      save: "Speichern",
      created: "Modell hinzugefügt: {name}",
      updated: "Modell aktualisiert",
      nameRequired: "Modellname ist erforderlich.",
      edit: "Bearbeiten",
      delete: "Modell löschen",
      confirmDelete: "Modell „{name}“ löschen? Die Auswahl von {colors} Farben entfällt ebenfalls (die Farben bleiben in der gemeinsamen Liste). Nicht rückgängig zu machen.",
      deleted: "Modell gelöscht",
      printPlaces: "Druckbereiche",
      mockupViews: "Mockup-Ansichten",
      removeChip: "{name} entfernen",
      chipAdd: "Hinzufügen (Enter)",
      ageGroup: "Altersgruppe",
      genderHint: "Unisex-Modelle haben beide markiert; ein Damenmodell nur Weiblich.",
      placesHint: "Nach Kleidungsart: Schultern bei Kurzarm, Ärmel innen/außen bei Langarm, bei Shorts nur Brust/Rücken/Tasche.",
      angleLabel: "Richtung / Position",
      pickModelFirst: "Zuerst das Produktmodell wählen"
    },
    err: {
      name: "Der Name muss 1-{max} Zeichen lang sein.",
      exists: "\"{name}\" gibt es schon.",
      notFound: "Eintrag nicht gefunden."
    },
    colors: {
      tooMany: "Ein Modell kann höchstens {max} Farben haben."
    },
    rename: "Umbenennen",
    delete: "Löschen",
    colorsCard: {
      title: "Farben",
      open: "Farbliste öffnen",
      subtitle: "Die eine Farbliste für die ganze App.",
      mockupNote: "Farben kommen aus der gemeinsamen Liste; zum Hinzufügen oder Bearbeiten:",
      mockupNoColors: "Um Mockups hochzuladen, zuerst Farben zur gemeinsamen Liste hinzufügen:"
    },
    pick: {
      count: "{on} / {total} ausgewählt",
      hint: "Auf eine Farbe klicken, um sie dem Modell hinzuzufügen oder zu entfernen; wird sofort gespeichert. Neue Farben werden hier nicht angelegt; zur gemeinsamen Liste:",
      showAll: "Alle",
      showOn: "Im Modell",
      showOff: "Nicht im Modell",
      addVisible: "Angezeigte hinzufügen ({count})",
      removeVisible: "Angezeigte entfernen ({count})",
      noShared: "Die gemeinsame Farbliste ist leer. Zuerst unter Farben Farben anlegen, dann hier auswählen.",
      profileHint: "Erstellt ein inaktives Profil mit den Größen des Modells (Size) und seinen {count} ausgewählten Farben (Color). Nichts wird an Etsy gesendet.",
      mockupTitle: "Mockup-Status",
      mockupAll: "Alle Farben dieses Modells haben ein leeres Mockup.",
      mockupMissing: "{count} von {total} Farben haben noch kein leeres Mockup:",
      noneOnModel: "Dieses Modell hat noch keine Farben. Über Bearbeiten hinzufügen."
    },
    sizes: {
      addPh: "Größe hinzufügen (Enter)",
      add: "Größe hinzufügen",
      left: "{size} nach links",
      right: "{size} nach rechts",
      remove: "{size} entfernen",
      presets: "Vorlagen:",
      preset: {
        adult: "Erwachsene XS–5XL",
        youth: "Jugend YXS–YXL",
        toddler: "Kleinkind 2T–5T",
        baby: "Baby NB–24M"
      },
      clear: "Alle entfernen"
    },
    chart: {
      title: "Maßtabelle und Kosten",
      hint: "Größen mit Breite und Länge kommen in die Tabelle (leerer Ärmel = 0). Gespeichert in Zoll.",
      cost: "Kosten",
      fillCost: "Erste Kosten auf leere übertragen",
      builder: "Tabelle erstellen",
      builderHint: "Wird aus den Modelldaten als PNG gezeichnet (2000 px breit, im Browser, kostenlos). Texte sind für Etsy-Käufer auf Englisch; alles ist änderbar. Stileinstellungen werden in diesem Browser gespeichert, damit alle Modelle gleich aussehen.",
      kinds: {
        size: "Größentabelle",
        color: "Farbtabelle",
        care: "Pflege",
        order: "Bestellschritte",
        details: "Produktdetails"
      },
      titleLabel: "Titel (auch Bildname)",
      titleHint: "{store_name} = Shopname (Stil → Shopname, sonst dein Etsy-Shop), {chart_type} = Chart-Typ (Size, Color…). Auch der Dateiname kommt aus diesem Titel.",
      subtitle: "Untertitel",
      theme: "Design",
      themes: {
        light: "Hell",
        dark: "Dunkel",
        warm: "Warm"
      },
      accent: "Akzent",
      unit: "Einheit",
      units: {
        both: "Zoll und cm",
        in: "Zoll",
        cm: "cm"
      },
      sleeve: "Ärmellänge zeigen",
      order: "Farbreihenfolge",
      lines: "Punkte (einer pro Zeile)",
      footer: "Fußnote",
      addToModel: "Zum Modell hinzufügen",
      noSizes: "Das Modell hat keine Maßtabelle; zuerst unter Bearbeiten die Maße eintragen.",
      noColors: "Das Modell hat keine Farben; zuerst oben Farben wählen.",
      st: {
        title: "Stil",
        hint: "Gilt für alle Charts und Modelle; wird in diesem Browser gespeichert.",
        reset: "Standard wiederherstellen",
        tabs: {
          font: "Schrift",
          color: "Farbe",
          brand: "Marke",
          layout: "Layout"
        },
        titleFont: "Titelschrift",
        bodyFont: "Textschrift",
        titleSize: "Titelgröße",
        bodySize: "Textgröße",
        bold: "Fetter Text",
        palettes: {
          light: "Hell",
          dark: "Dunkel",
          warm: "Warm",
          sage: "Salbei",
          navy: "Marine",
          blush: "Rosé",
          mono: "Schwarz-Weiß"
        },
        c: {
          bg: "Hintergrund",
          text: "Text",
          muted: "Gedämpfter Text",
          headBg: "Kopfzeile",
          headText: "Kopfzeilentext",
          row: "Zeilenfläche",
          line: "Linien",
          accent: "Akzent"
        },
        bgImage: "Hintergrundbild",
        bgOverlay: "Farbschleier über dem Bild",
        radius: "Eckenradius",
        border: "Rahmen",
        logo: "Logo",
        shopName: "Shopname",
        slogan: "Slogan (unten)",
        logoPos: "Position Logo / Shopname",
        pos: {
          top: "Oben",
          bottom: "Unten"
        },
        watermark: "Shopname als Wasserzeichen",
        ratio: "Seitenverhältnis",
        swatch: "Form der Farbfelder",
        shape: {
          square: "Quadrat",
          circle: "Kreis",
          tee: "T-Shirt"
        },
        columns: "Spalten",
        columnsHint: "Für Farb- und Pflege-Charts; 0 = automatisch.",
        auto: "Auto",
        diagram: "Maßpfeile auf einer T-Shirt-Zeichnung",
        pick: "Wählen",
        clear: "Entfernen",
        badImage: "Bild konnte nicht gelesen werden."
      },
      perPage: "Farben pro Chart",
      allOnOne: "Alle in einem Chart",
      pagesInfo: "{colors} Farben → {pages} Charts",
      addedPages: "{name}: {count} Charts hinzugefügt.",
      sizesLabel: "Größen",
      sizesAll: "Alle",
      sizesNone: "Keine",
      sizesColorHint: "Markierte Größen stehen unter der Farbtabelle in einer \"Sizes:\"-Zeile.",
      sizesSizeHint: "Markierte Größen erscheinen in der Maßtabelle.",
      open: "Chart erstellen",
      modelPick: "Modell",
      design: "Designbild (auf jeder Farbe)",
      designSize: "Designgröße",
      designHint: "Käufer sehen, wie das Design auf jeder Farbe wirkt. Transparentes PNG empfohlen; die T-Shirt-Form wird automatisch gewählt.",
      mockupHint: "Jedes Design dieses Profils automatisch auf jede Farbe setzen: Die Tabelle wird ohne Design in die Blank-Mockup-Bibliothek gelegt, bekommt auf jeder Farbe einen Druckbereich und wird mit diesem Profil verknüpft.",
      mockupSave: "Als Blank-Mockup speichern ({count} Seiten)",
      mockupSaved: "{count} Farbtabellen wurden als Blank-Mockups hinzugefügt und verknüpft.",
      mockupTooMany: "Ein Mockup hat höchstens {max} Bereiche: wähle {max} oder weniger Farben pro Seite.",
      sizePerModel: "Die Maßtabelle gilt pro Modell; die anderen Charts fassen alle Modelle des Profils zusammen."
    },
    order: {
      alpha: "A–Z",
      darkFirst: "Dunkle zuerst",
      lightFirst: "Helle zuerst",
      list: "Listenreihenfolge"
    },
    tax: {
      title: "Etsy-Kategorie",
      none: "Nicht gewählt",
      fromType: "von der Hauptart",
      change: "Ändern",
      useDefault: "Standard der Hauptart verwenden",
      clear: "Leeren",
      loading: "Etsy-Kategorien werden geladen…",
      typeDefault: "Standard-Etsy-Kategorie",
      typeHint: "Gilt für Modelle dieser Hauptart ohne eigene Auswahl (z. B. Bekleidung → T-shirts)."
    },
    costs: {
      title: "Kosten pro Größe",
      hint: "Einkaufspreis des Rohlings (USD). Druck, Verpackung und Versand unter Einstellungen → Etsy-Gebühren → Allgemeine Produktkosten.",
      saved: "Kosten gespeichert."
    },
    matrix: {
      title: "Größe × Farbe Kombinationen",
      count: "{on} / {total} verfügbar",
      hint: "Markiert = diese Farbe gibt es in dieser Größe. Zelle, Größenkopf (ganze Spalte) oder Farbname (ganze Zeile) anklicken; wird sofort gespeichert. Nicht verfügbare werden in Profilen und Inseraten automatisch deaktiviert.",
      toggleSize: "Spalte {size} umschalten",
      toggleColor: "Zeile {color} umschalten"
    },
    media: {
      title: "Feste Bilder",
      hint: "Feste Bilder des Modells wie Größentabelle, Farbtabelle und Pflegehinweise. Beim Hochladen von Entwürfen nach den Mockups und den festen Fotos des Profils in dieser Reihenfolge angehängt (nur mit „Zum Inserat“). Drive: Ordner Katalogbilder.",
      nameLabel: "Bildname",
      namePh: "z. B. Size Chart",
      nameHint: "Der Dateiname entsteht aus diesem Namen (z. B. comfort-colors-1717-size-chart.png). Leer = Name der hochgeladenen Datei.",
      upload: "Foto hochladen",
      empty: "Noch keine festen Bilder. Foto hochladen oder Tabelle erstellen.",
      include: "Zum Inserat",
      left: "Nach links",
      right: "Nach rechts",
      chart: "Tabelle",
      pending: "Wird hochgeladen…",
      failed: "Hochladen fehlgeschlagen",
      added: "Hinzugefügt: {name}",
      confirmDelete: "„{name}“ löschen? Die Drive-Datei kommt in den Papierkorb.",
      noDrive: "Google Drive ist nicht verbunden; zum Hochladen Einstellungen → Google Drive."
    },
    multi: {
      title: "Profil erstellen",
      subtitle: "Ein Profil aus einem oder mehreren Modellen.",
      noModels: "Der Katalog hat keine Modelle. Zuerst Hauptart, Marke und Modell anlegen.",
      colorN: "{count} Farben",
      main: "Haupt",
      mainHint: "Hauptmodell: Etsy-Kategorie des Inserats und die Codes {brand} {fabric} {care} stammen davon.",
      makeMain: "Zum Hauptmodell",
      styleLabel: "Style-Name",
      check: "Prüfung",
      pickHint: "Links Modelle wählen.",
      single: "Ein Modell: Size × Color.",
      multi: "{count} Modelle: Style × Size × Color.",
      sizes: "Größen ({count})",
      colors: "{count} Farben",
      products: "{enabled} aktiv / {total} Kombinationen (Etsy-Grenze {cap})",
      closed: "{count} Kombinationen aus",
      missingSizes: "Fehlende Größen: {list}",
      missingColors: "Fehlende Farben: {list}",
      photos: "Modellbilder fürs Inserat: {count}",
      ok: "Das Profil kann erstellt werden.",
      name: "Profilname (optional)",
      namePh: "Leer = aus Modellnamen",
      create: "Profil erstellen",
      createHint: "Das Profil wird inaktiv und lokal erstellt; Preise im Profileditor setzen. Nichts wird an Etsy gesendet.",
      withOthers: "Profil zusammen mit anderen Modellen erstellen →",
      err: {
        dupLabels: "Style-Namen müssen verschieden sein.",
        emptyLabel: "Jedem Modell einen Style-Namen geben.",
        noSizes: "Die gewählten Modelle haben keine Größen.",
        noColors: "Die gewählten Modelle haben keine Farben.",
        tooManySizes: "Eine Variation kann höchstens 70 Größen haben.",
        tooManyColors: "Eine Variation kann höchstens 70 Farben haben.",
        tooManyProducts: "Die Zahl der Kombinationen überschreitet Etsys Grenze; weniger Modelle oder Farben.",
        noneEnabled: "Keine Kombination ist aktiv.",
        noModels: "Diesem Profil ist kein Katalogmodell zugeordnet.",
        valueTooLong: "Ein Größenwert ist länger als 20 Zeichen; Modell-Label kürzen (z. B. \"Youth Sweat\")."
      },
      warn: {
        modelNoColors: "Ein Modell hat keine Farben; alle seine Kombinationen sind aus.",
        noCosts: "Ein Modell hat keine Größenkosten; die Gewinnrechnung bleibt unvollständig.",
        colorsDropped: "Einige Farben passten nicht ins Limit von 400 Varianten; die meistgeteilten Farben wurden gewählt."
      },
      maxSize: "Größte Größe",
      allSizes: "Alle",
      dropped: "{count} Farben passten nicht ins 400er-Limit (max. {limit} Farben; die meistgeteilten wurden gewählt):",
      layout: "Varianten-Aufbau",
      layouts: {
        combined: "Kombiniert (T-shirt / S)",
        split: "Getrennt (Style × Size)"
      },
      layoutHint: {
        combined: "Eine Size-Liste: jedes Modell nur mit seinen Größen; mehr Farben im selben 400er-Limit.",
        split: "Style und Size getrennt; Größen werden zusammengeführt, fehlende geschlossen (weniger Farben)."
      }
    },
    sync: {
      title: "Katalogmodelle",
      hint: "Dieses Profil wurde aus Katalogmodellen erstellt. Ändern sich Größen, Farben, Kombinationen oder Kosten am Modell, mit „Aus Modellen aktualisieren“ übernehmen; Preise bleiben.",
      run: "Aus Modellen aktualisieren",
      previewHint: "Anzuwendende Änderungen (nur dieses Profil; Inserate werden separat an Etsy gesendet):",
      none: "Keine Änderungen; das Profil entspricht den Modellen.",
      added: "{name} hinzufügen: {list}",
      removed: "{name} entfernen: {list}",
      closed: "{count} Kombinationen werden deaktiviert",
      opened: "{count} Kombinationen werden aktiviert",
      costs: "Kosten werden aktualisiert",
      apply: "Anwenden",
      done: "Profil aus den Modellen aktualisiert.",
      linked: "{count} leere Mockups mit dem Profil verknüpft.",
      mediaTitle: "Modellbilder (inkl. Charts)",
      mediaEmpty: "Die verknüpften Modelle haben noch keine festen Bilder. Füge sie auf der Modellseite im Katalog hinzu.",
      mediaHint: "Werden beim Senden von Entwürfen nach den Profilfotos angehängt. Entferne den Haken bei Bildern, die du in diesem Profil nicht willst."
    },
    mock: {
      title: "Leere Mockups",
      matched: "{count} leere Mockups passen zu diesem Modell (Farbe + Art).",
      allGood: "alles in Ordnung",
      noBox: "{count} Mockups ohne Druckbereich",
      missing: "Farben ohne Mockup: {list}",
      noBoxTitle: "{count} Mockups ohne Druckbereich",
      noBoxHint: "Auf Mockups ohne Druckbereich kann kein Design platziert werden. Zeichne den Bereich auf der Seite Leere Mockups.",
      missingTitle: "{count} Farben ohne leeres Mockup",
      cardBadge: "{count} Hinweise",
      cardHint: "Einige Mockups haben keinen Druckbereich oder einige Farben kein Mockup.",
      tableHint: "Status der leeren Mockups je Farbe (Farbe + Art). Aus einer fehlenden Zeile öffnen sich die Mockup-Vorlagen mit dieser Farbe.",
      noColors: "Dieses Modell hat keine Farben.",
      state: {
        all: "Alle",
        ready: "Bereit",
        noBox: "Kein Druckbereich",
        missing: "Kein Mockup"
      },
      col: {
        color: "Farbe",
        state: "Status",
        mockups: "Mit Bereich / Mockups"
      },
      action: {
        upload: "Mockup hochladen",
        box: "Bereich zeichnen"
      },
      category: "Kategorie",
      theme: "Thema",
      addNew: "+ Neu",
      newPh: "Neuer Wert, Enter"
    },
    age: {
      adult: "Erwachsene",
      youth: "Kinder",
      baby: "Baby"
    },
    gender: {
      Male: "Männlich",
      Female: "Weiblich"
    },
    place: {
      front: "Brust",
      back: "Rücken",
      pocket: "Tasche (linke Brust)",
      collar: "Nacken / Kragen",
      shoulder_right: "Rechte Schulter",
      shoulder_left: "Linke Schulter",
      sleeve: "Rechter Ärmel außen",
      sleeve_right_inner: "Rechter Ärmel innen",
      sleeve_left_outer: "Linker Ärmel außen",
      sleeve_left_inner: "Linker Ärmel innen"
    },
    angle: {
      front: "Vorne",
      back: "Hinten",
      right: "Rechte Seite",
      left: "Linke Seite",
      close_print: "Nahaufnahme – Druck",
      close_pocket: "Nahaufnahme – Tasche",
      close_neck: "Nahaufnahme – Kragen",
      close_sleeve: "Nahaufnahme – Ärmel",
      close_fabric: "Nahaufnahme – Stoff"
    },
    person: {
      label: "Person",
      none: "— (alle)",
      dad: "Papa",
      mom: "Mama",
      girl: "Mädchen",
      boy: "Junge",
      baby_girl: "Baby (Mädchen)",
      baby_boy: "Baby (Junge)",
      man: "Mann",
      woman: "Frau",
      bride: "Braut",
      maid_of_honor: "Trauzeugin",
      bridesmaid: "Brautjungfer",
      groom: "Bräutigam",
      p1: "Person 1",
      p2: "Person 2",
      p3: "Person 3",
      p4: "Person 4",
      p5: "Person 5",
      p6: "Person 6",
      designLabel: "Wessen Design",
      designHint: "Bei Familien-/Paar-/Braut-/Gruppen-Mockups bekommt jede Box das Design dieser Person; leer = Einzeldesign."
    }
  },
  studio: {
    noKey: "Kein Gemini-API-Schlüssel. Lege in Vercel die Umgebungsvariable GEMINI_API_KEY an und deploye neu (Einstellungen → KI).",
    noDrive: "Google Drive ist nicht verbunden; erzeugte Bilder werden in Drive gespeichert. In den Einstellungen verbinden.",
    placement: {
      front: "Vorne",
      back: "Hinten",
      sleeve: "Ärmel",
      pocket: "Tasche",
      neck: "Nacken"
    },
    variant: {
      base: "Basis",
      dark: "Dunkle Tinte",
      light: "Helle Tinte",
      neutral: "Neutral"
    },
    variantHint: {
      dark: "Für helle Shirts; auf weißem Hintergrund erzeugt.",
      light: "Für dunkle Shirts; auf schwarzem Hintergrund erzeugt.",
      neutral: "Auf hellen und dunklen Shirts lesbar; auf Magenta erzeugt."
    },
    prompt: {
      subtitle: "Design-Prompts aus einer Nische erstellen.",
      formTitle: "Prompts erzeugen",
      formHint: "Textmodell: {model}. Kosten pro Prompt sind winzig (10 Prompts ≈ $0.004).",
      keyword: "Nische / Suchphrase",
      keywordPh: "z. B. teacher valentine, retro mama, dog dad",
      keywordRequired: "Gib eine Nische oder Phrase ein.",
      count: "Anzahl",
      spec: "Set / Personalisierung",
      noSpec: "Keine (Einzeldesign)",
      styles: "Stile (leer = Modell wählt)",
      audience: "Zielgruppe",
      includeText: "Text im Design",
      textHintPh: "Textideen (optional), z. B. Teach Love Inspire",
      notes: "Notizen",
      notesPh: "z. B. Pastellfarben, Herzmotiv, Kinderzeichnung",
      generate: "{count} Prompts erzeugen",
      addManual: "Prompt manuell hinzufügen",
      titlePh: "Titel",
      manualPh: "Bild-Prompt (Englisch empfohlen)",
      saveManual: "Prompt speichern",
      created: "{count} Prompts hinzugefügt.",
      filter: {
        all: "Alle",
        new: "Neu",
        generated: "Erzeugt"
      },
      selected: "{count} ausgewählt",
      archive: "Archivieren",
      confirmDelete: "{count} Prompts löschen? Erzeugte Bilder bleiben.",
      toGenerate: "Designs aus Auswahl erzeugen ({count})",
      empty: "Noch keine Prompts. Oben aus Ideen auswählen oder mit dem Formular für eine Nische erzeugen.",
      generated: "{count} Bilder",
      text: "Text",
      textPh: "Text im Design (leer = ohne Text)"
    },
    bulk: {
      title: "Prompts aus Ideen erzeugen",
      perIdea: "Pro Nische",
      run: "{count} Prompts erzeugen",
      done: "{count} Prompts erzeugt ({ideas} Nischen).",
      fromNiche: "Prompts für diese Nische erzeugen"
    },
    gen: {
      subtitle: "Designs aus Prompts erstellen.",
      pickPrompts: "Prompts",
      pickHint: "Wähle die zu erzeugenden Prompts. Für neue Prompts:",
      selectNew: "Neue auswählen",
      options: "Erzeugungseinstellungen",
      model: "Bildmodell",
      size: "Größe",
      aspect: "Format",
      variants: "Varianten",
      jobs: "{prompts} Prompts → {images} Bilder",
      estimate: "Geschätzte Kosten: ${usd}",
      sizeFallback: "Dieses Modell unterstützt die Größe nicht; 1K wird verwendet.",
      spent: "Letzte 30 Tage: ${usd} ({count} Bilder)",
      run: "{count} Bilder erzeugen",
      stop: "Stopp",
      progress: "{done}/{total} fertig, {failed} Fehler",
      done: "{count} Bilder erzeugt.",
      note: "Bilder werden einzeln erzeugt (ein 4K-Bild kann 30-90 s dauern). Seite offen lassen. Für Druck 2K oder 4K empfohlen.",
      recent: "Zuletzt erzeugt",
      noImages: "Noch keine Bilder.",
      failed: "Erzeugung fehlgeschlagen",
      confirmDelete: "{count} Bilder löschen? Drive-Dateien kommen in den Papierkorb.",
      personalHint: "personalisierbar: Textbereich bleibt leer",
      openEditor: "Im Editor öffnen"
    },
    clean: {
      subtitle: "Hintergrund entfernen, säubern, zuschneiden.",
      settings: "Bereinigung",
      settingsHint: "Die Hintergrundfarbe ergibt sich aus der Variante (weiß / schwarz / magenta). Teste zuerst Vorschau an einem Bild.",
      tolerance: "Hintergrundtoleranz",
      feather: "Weiche Kante",
      specks: "Fleckenentfernung (kleinste Insel)",
      off: "Aus",
      speckPx: "Flecken kleiner als {px} px",
      outerOnly: "Nur äußerer Hintergrund",
      outerOnlyHint: "Erhält die Hintergrundfarbe im Design (z. B. weiße Buchstabeninnenräume).",
      trim: "Rand zuschneiden",
      skipKey: "Hintergrund nicht entfernen (bereits transparent)",
      preview: "Vorschau",
      previewing: "Vorschau wird erstellt…",
      previewTitle: "Vorschau (auf hell und dunkel)",
      report: "{w} × {h} px · {specks} Flecken entfernt",
      actions: "Aktionen",
      working: "Verarbeite {done}/{total}…",
      zip: "Bereinigen und ZIP laden ({count})",
      section: "Bereich",
      noSections: "Lege zuerst einen Bereich an.",
      export: "Bereinigen und in Bereich übernehmen ({count})",
      exportHint: "Jeder Prompt wird eine SKU; seine Varianten sind deren Designs (mit Tintenton). Mockups und Angebote entstehen dann in Angebote erstellen.",
      exporting: "Übernehme {done}/{total}…",
      exportedOk: "{count} SKUs in den Bereich übernommen.",
      exported: "Übernommen",
      showExported: "Übernommene auch zeigen",
      empty: "Nichts zu bereinigen. Erzeuge zuerst Bilder.",
      api: "Externe Hintergrundentfernung",
      apiNone: "Kein API-Schlüssel (REMOVE_BG_API_KEY oder PHOTOROOM_API_KEY). Die lokale Bereinigung reicht für die meisten flachen Hintergründe; Preise auf der Seite API-Preise.",
      apiRun: "Mit {provider} entfernen ({count})"
    },
    spec: {
      subtitle: "Mehrteilige und personalisierbare Designs.",
      new: "Neue Definition",
      empty: "Noch keine Definitionen.",
      hint: "Jeder Teil wird ein eigener Prompt; Felder füllt der Käufer aus.",
      name: "Name",
      namePh: "z. B. Familientreffen vorne+hinten, Lehrer-Shirt mit Namen",
      kindLabel: "Art",
      kind: {
        single: "Einzeldesign",
        multi: "Mehrteilig (Set)",
        personal: "Personalisierbar"
      },
      parts: "Teile (Platzierung)",
      partsHint: "Z. B. Vorne: kleines Taschenlogo, Hinten: großes Hauptdesign, Ärmel: Jahr.",
      addPart: "Teil hinzufügen",
      partNotePh: "Was kommt auf diesen Teil?",
      fields: "Personalisierungsfelder",
      fieldsHint: "Angaben, die der Käufer eintippt. Jedes Feld steht im Design als fester Platzhalter (NAME, YEAR, CUSTOM TEXT…); vor dem Druck ersetzt du ihn mit den Angaben des Käufers.",
      addField: "Feld hinzufügen",
      fieldLabel: "Feld (z. B. Name)",
      fieldExample: "Beispiel (z. B. Emma)",
      fieldMax: "Max. Zeichen",
      required: "Pflicht",
      promptNotes: "Prompt-Notizen",
      promptNotesPh: "z. B. Textbereich mittig auf der Brust, Schreibschrift, Jahr am Ärmel",
      instructions: "Käuferanleitung (Etsy-Personalisierung)",
      instructionsHint: "Etsy akzeptiert bis zu 1024 Zeichen. In die Personalisierungsfrage des Profils einfügen.",
      autoInstructions: "Aus Feldern erstellen",
      copy: "Kopieren",
      copied: "Kopiert",
      saved: "Definition gespeichert",
      confirmDelete: "Definition \"{name}\" löschen? Prompts bleiben.",
      toPrompts: "Damit Prompts erzeugen",
      promptCount: "{count} Prompts",
      needFields: "Für Personalisierung mindestens ein Feld hinzufügen",
      placeholder: "Platzhalter",
      placeholderHint: "Fester Text, der so im Design steht (Großbuchstaben), z. B. NAME",
      presets: "Schnellfeld:",
      samples: "Beispielwert-Sets",
      sampleCount: "Wie viele Beispiele",
      autoSamples: "Automatisch füllen",
      addSample: "Beispiel hinzufügen",
      samplesHint: "Beispielwerte ({placeholders}) werden im Editor für Angebots- und Mockup-Bilder genutzt; keine neue Bilderzeugung nötig, kostenlos.",
      samplesCost: "{count} Beispiel-Sets; jedes wird im Editor sofort zum Bild ($0)."
    },
    price: {
      geminiOn: "Verbunden (GEMINI_API_KEY gesetzt)",
      geminiOff: "Kein Schlüssel"
    },
    settings: {
      tab: "KI",
      title: "Designstudio (Gemini)",
      hint: "Modellauswahl für Prompt- und Designerzeugung. Der API-Schlüssel liegt in einer Server-Umgebungsvariable und wird hier nicht eingegeben.",
      step1: "Erstelle einen Gemini-API-Schlüssel auf aistudio.google.com (Abrechnung muss aktiv sein; Bildmodelle haben kein kostenloses Kontingent).",
      step2: "Vercel → Project → Settings → Environment Variables: GEMINI_API_KEY hinzufügen (Production und Development).",
      step3: "Neu deployen. Optional: REMOVE_BG_API_KEY oder PHOTOROOM_API_KEY.",
      textModel: "Textmodell (Prompts)",
      imageModel: "Bildmodell",
      custom: "Andere Modell-ID…",
      bgApis: "Externe Hintergrund-APIs",
      bgOn: "Aktiv: {list}",
      bgOff: "Keine — lokale Bereinigung wird verwendet."
    },
    err: {
      api: "Gemini-Anfrage fehlgeschlagen.",
      auth: "Gemini-Schlüssel ungültig oder nicht berechtigt.",
      rate: "Gemini-Ratenlimit erreicht; gleich erneut versuchen.",
      model: "Modell nicht gefunden oder nicht unterstützt.",
      network: "Gemini nicht erreichbar.",
      blocked: "Die Anfrage wurde vom Sicherheitsfilter blockiert.",
      empty: "Gemini lieferte eine leere Antwort.",
      noImage: "Gemini lieferte kein Bild.",
      noKey: "GEMINI_API_KEY ist nicht gesetzt.",
      noPrompts: "Aus der Antwort konnten keine Prompts gelesen werden; erneut versuchen.",
      notFound: "Eintrag nicht gefunden.",
      promptShort: "Der Prompt muss mindestens 10 Zeichen haben.",
      name: "Name ist erforderlich.",
      nameTaken: "\"{name}\" gibt es schon.",
      drive: "Google Drive ist nicht verbunden.",
      invalid: "Ungültige Anfrage."
    },
    tpl: {
      subtitle: "Vorlagen mit bearbeitbarem Text.",
      newTitle: "Neue Vorlage",
      newHint: "Wähle einen Prompt mit erzeugten Bildern. Variantenbilder (hell, dunkel, neutral), Felder und Beispiele des Sets werden übernommen; Gemini schaut auf das Bild und schlägt ein Textlayout vor (≈$0).",
      noPrompts: "Noch keine Prompts mit Bildern.",
      create: "Vorlage erstellen",
      starHint: "★ = mit Personalisierungs-Set erzeugter Prompt. In Klammern die Variantenzahl.",
      empty: "Noch keine Vorlagen.",
      confirmDelete: "Vorlage \"{name}\" löschen? Bilder bleiben.",
      noAiLayout: "KI-Layout nicht verfügbar (kein Schlüssel oder Fehler); Standardlayout verwendet.",
      back: "Vorlagen",
      unsaved: "Nicht gespeichert",
      saved: "Vorlage gespeichert",
      suggest: "KI-Layout vorschlagen",
      suggestConfirm: "Es gibt ungespeicherte Änderungen. Textebenen werden durch den KI-Vorschlag ersetzt; fortfahren?",
      suggested: "{count} Textebenen vorgeschlagen.",
      layers: "Ebenen",
      artwork: "Motiv",
      addField: "Feld hinzufügen",
      addText: "Festen Text hinzufügen",
      newText: "Text",
      removeBg: "Hintergrund entfernen",
      showShirt: "Auf Shirtfarbe ansehen",
      previewValues: "Vorschau:",
      pickSample: "Beispiel wählen…",
      noVariantImage: "Kein Bild für diese Variante.",
      canvasHint: "Ebenen ziehen, an den Ecken skalieren, oben drehen. Strg+S speichert. Die Ansicht entspricht der Druckdatei.",
      textProps: "Text",
      pickLayer: "Eigenschaften",
      pickLayerHint: "Wähle eine Ebene auf der Fläche oder in der Liste.",
      centerX: "Horizontal zentrieren",
      centerY: "Vertikal zentrieren",
      forward: "Nach vorne",
      backward: "Nach hinten",
      font: "Schrift",
      uploadFont: "Schrift hochladen",
      uploadingFont: "Schrift wird hochgeladen…",
      fontNamePrompt: "Schriftname (so erscheint er in der Liste):",
      fontAdded: "Schrift hinzugefügt: {name}",
      deleteFontConfirm: "Schrift \"{name}\" löschen? Vorlagen damit fallen auf die Standardschrift zurück.",
      size: "Größe (px)",
      angle: "Winkel",
      spacing: "Buchstabenabstand",
      lineHeight: "Zeilenhöhe",
      curve: "Bogen",
      curveWidth: "Bogenbreite (px)",
      fill: "Farbe (pro Variante)",
      colorToAll: "Diese Farbe auf alle Varianten anwenden",
      stroke: "Kontur",
      strokeWidth: "Konturstärke",
      strokeColor: "Konturfarbe",
      shadow: "Schatten",
      blur: "Unschärfe",
      shadowColor: "Schattenfarbe",
      width: "Breite (px)",
      opacity: "Deckkraft",
      tabs: {
        samples: "Beispiele & Angebot",
        order: "Bestelldatei",
        bulk: "Sammelbestellung",
        etsy: "Etsy-Anleitung",
        copy: "Kopieren"
      },
      outVariants: "Varianten:",
      samplesHint: "Angebots- und Mockup-Bilder mit Beispielnamen. Jedes Beispiel × gewählte Variante wird ein PNG (4500×5400, 300 ppi, transparent).",
      addCurrent: "Vorschauwerte hinzufügen",
      downloadSamples: "Beispiele laden ({count})",
      exportSection: "Als SKU in Bereich übernehmen ({count})",
      exportHint: "Mit dem ersten Beispiel wird jede Variante ein Design; Mockups und Angebote entstehen in Angebote erstellen.",
      exported: "SKU erstellt: {code}",
      orderHint: "Gib die Angaben des Käufers ein; für die gewählten Varianten werden Druckdateien geladen.",
      previewOrder: "Auf der Fläche zeigen",
      downloadOrder: "Druckdatei laden",
      tooLong: "Feld über dem Limit: {fields}",
      bulkHint: "Eine Bestellung pro Zeile; Werte mit Komma, Tab oder ; in dieser Reihenfolge: {fields}.",
      bulkCount: "{rows} Bestellungen → {files} Dateien",
      downloadBulk: "Alle als ZIP laden",
      copyHint: "Dieses Textlayout auf ein anderes Design (Bilder eines anderen Prompts) kopieren oder eine Kopie desselben Designs öffnen.",
      copySame: "Gleiches Design (Kopie)",
      copyRun: "Kopieren und öffnen",
      err: {
        noImages: "Dieser Prompt hat keine erzeugten Bilder.",
        noLayout: "Der KI-Layoutvorschlag war nicht lesbar; erneut versuchen.",
        fontName: "Schriftname ist erforderlich.",
        fontType: "Nur .ttf, .otf, .woff, .woff2 möglich.",
        fontSize: "Die Schriftdatei darf höchstens 3 MB groß sein."
      }
    },
    ideas: {
      hint: "Ideen aus dem Nischenkalender (+) und dem Nischenfinder (Zu Ideen hinzufügen). Auswählen und Anzahl pro Idee angeben; Stil, Zielgruppe, Text, Notizen und Set aus dem Formular unten gelten für alle. Klick auf den Namen übernimmt die Idee ins Formular.",
      newPh: "Neue Idee, z. B. retro teacher shirt",
      add: "Idee hinzufügen",
      open: "Offen (Idee + in Gestaltung)",
      anySeason: "Alle Saisons",
      toForm: "Ins Formular übernehmen (für eine Nische erzeugen)",
      promptCount: "{count} Prompts aus dieser Idee erzeugt",
      run: "{count} Prompts aus Auswahl erzeugen ({ideas} Ideen)",
      runHint: "Jede Idee ist ein eigener Gemini-Aufruf. Eine Idee mit Status „Idee“ wird nach dem Erzeugen zu „In Gestaltung“.",
      capped: "Höchstens {max} Ideen auf einmal."
    }
  },
  colorsPage: {
    view: "Ansicht",
    cards: "Karten",
    table: "Tabelle",
    bulk: {
      open: "Mehrere hinzufügen",
      title: "Farben gesammelt hinzufügen",
      hint: "Eine Farbe pro Zeile: Name, #Farbcode, light/dark (helles/dunkles Textil). Code und Ton sind optional; ohne Ton wird er aus dem Code geschätzt. Vorhandene Namen werden übersprungen.",
      summary: "{fresh} neu · {existing} schon vorhanden · {invalid} ungültig",
      invalid: "Ungültige Zeilen: {list}",
      add: "{count} Farben hinzufügen",
      done: "{added} Farben hinzugefügt, {skipped} waren schon vorhanden.",
      overLimit: "Farblimit erreicht; {count} Farben wurden nicht hinzugefügt.",
      light: "hell",
      dark: "dunkel"
    }
  },
  costs: {
    title: "Allgemeine Produktkosten",
    hint: "Feste Kosten pro verkauftem Artikel (USD). Der Rohling selbst wird im Katalog am Modell pro Größe eingetragen. Gewinn: Verkauf − Etsy-Gebühren − Rohling − diese − Ads.",
    print: "Druck (DTF/DTG)",
    packaging: "Verpackung",
    shipping: "Versandetikett",
    other: "Sonstiges",
    saved: "Kosten gespeichert.",
    total: "Summe pro Artikel: {total}"
  },
  sales2: {
    title: "Verkäufe",
    subtitle: "Bestellungen, Gebühren, Kosten und Gewinn.",
    synced: "{orders} Bestellungen gelesen.",
    lastSync: "Letzte Aktualisierung: {at}",
    neverSynced: "Noch nicht gelesen",
    firstSync: "Noch keine Bestellungen. Öffne oben Synchronisierungen und starte Verkäufe, um die Bestellungen des letzten Jahres zu lesen (kann einige Minuten dauern). Danach jede Nacht automatisch.",
    preset: {
      "7": "7 Tage",
      "30": "30 Tage",
      "90": "90 Tage",
      month: "Dieser Monat",
      lastMonth: "Letzter Monat",
      year: "Dieses Jahr"
    },
    from: "Von",
    to: "Bis",
    apply: "Anwenden",
    kpi: {
      revenue: "Umsatz",
      fees: "Etsy-Gebühren",
      cost: "Produktkosten",
      ads: "Etsy Ads",
      profit: "Nettogewinn",
      margin: "Marge",
      orders: "Bestellungen / Stück"
    },
    chart: "Täglicher Umsatz und Gewinn",
    tabs: {
      listings: "Inserate",
      style: "Modell (Style)",
      size: "Größe",
      color: "Farbe"
    },
    col: {
      listing: "Inserat",
      value: "Wert",
      units: "Stück"
    },
    empty: "Keine Verkäufe in diesem Zeitraum.",
    unknownCost: "{count} ohne Kosten",
    unknownCostHint: "Für diese Verkäufe wurden keine Kosten gefunden (Inserat ohne Profil oder Profil/Modell ohne Kosten); der Gewinn wirkt höher.",
    unknownCostTotal: "Bei {count} Stück sind die Kosten unbekannt; der Nettogewinn wirkt evtl. höher. Kosten in Profilen oder Katalogmodellen eintragen.",
    err: {
      failed: "Konnte nicht von Etsy lesen"
    },
    ads: {
      cardTitle: "Etsy-Ads-Tabellen",
      cardHint: "Die Etsy-API liefert keine Ads-Ausgaben pro Inserat. Die Inseratstabelle aus Etsy → Marketing → Etsy Ads für einen Zeitraum kopieren und einfügen; Ausgaben werden Inseraten zugeordnet und anteilig in Berichte übernommen.",
      paste: "Ads-Tabelle einfügen",
      none: "Noch keine Ads-Tabelle.",
      title: "Etsy-Ads-Tabelle",
      hint: "Im Etsy-Ads-Bereich den Zeitraum wählen, die Inseratstabelle mit Kopfzeile kopieren (oder CSV herunterladen) und hier einfügen. Derselbe Zeitraum ersetzt den alten.",
      placeholder: "Listing\tViews\tClicks\tOrders\tRevenue\tSpend\n…",
      preview: "Vorschau",
      save: "{count} Zeilen speichern",
      saved: "{rows} Zeilen gespeichert ({matched} Inseraten zugeordnet).",
      clicks: "Klicks",
      spend: "Ausgaben",
      revenue: "Ads-Umsatz",
      match: "Inserat",
      unmatched: "nicht zugeordnet",
      importLine: "{rows} Zeilen · {matched} zugeordnet · {spend}",
      confirmDelete: "Ads-Tabelle dieses Zeitraums löschen?",
      err: {
        empty: "Die Tabelle ist leer oder einzeilig.",
        noHeader: "Keine Kopfzeile gefunden: Tabelle mit den Spalten „Listing“ und „Spend“ kopieren.",
        noRows: "Keine Zeilen gefunden."
      }
    }
  },
  syncPanel: {
    aria: "Synchronisierungen",
    title: "Synchronisierungen",
    description: "Status aller Synchronisierungen.",
    openSettings: "In den Einstellungen öffnen",
    run: "Starten",
    check: "Prüfen",
    checkAll: "Alle prüfen",
    safety: "Etsy wird nur gelesen; in Drive wird nichts gelöscht.",
    nightly: "nachts",
    nightlyLast: "Letzte nächtliche Prüfung {time}",
    cronMissing: "CRON_SECRET ist nicht gesetzt, die nächtliche Prüfung läuft nicht.",
    listingsDone: "Angebote gelesen: {created} neu, {updated} aktualisiert.",
    status: {
      ok: "OK",
      issues: "Achtung",
      error: "Fehler",
      skipped: "Übersprungen",
      never: "Nie gelaufen"
    },
    items: {
      listings: {
        name: "Angebote",
        desc: "Holt deine Etsy-Angebote in die App (nur lesen)."
      },
      sales: {
        name: "Verkäufe",
        desc: "Liest Etsy-Bestellungen; läuft auch jede Nacht von selbst."
      },
      "sections-etsy": {
        name: "Bereiche",
        desc: "Vergleicht die Etsy-Shopbereiche mit denen in der App."
      },
      "etsy-refs": {
        name: "Versand und Rückgabe",
        desc: "Prüft, ob Versand-, Rückgabe- und Bearbeitungseinstellungen der Profile auf Etsy noch existieren."
      },
      "drive-folders": {
        name: "Drive-Ordner",
        desc: "Prüft, ob Bereichs-, Profil- und SKU-Ordner in Drive vorhanden sind."
      },
      "profile-blank-mockups": {
        name: "Mockup-Vorlagen",
        desc: "Prüft leere Mockup-Dateien in Drive und ihre Namen."
      },
      "profile-media": {
        name: "Profilfotos",
        desc: "Prüft feste Fotos und Videos der Profile in Drive."
      },
      designs: {
        name: "Designdateien",
        desc: "Prüft SKU-Designdateien in Drive und ihre Namen."
      },
      "generated-mockups": {
        name: "Erzeugte Mockups",
        desc: "Prüft, ob erzeugte Mockup-Bilder noch in Drive vorhanden sind."
      }
    }
  },
  drv: {
    open: "Öffnen",
    path: "Ordnerpfad",
    home: "Hauptordner",
    search: "In Drive suchen",
    searchResults: "Suche: „{q}“",
    clear: "Leeren",
    empty: "Dieser Ordner ist leer.",
    truncated: "Die ersten 500 Einträge werden angezeigt; Suche eingrenzen.",
    google: "Nicht hier? Bei Google auswählen",
    selected: "{count} ausgewählt",
    pick: "Auswählen",
    pickFolder: "Ordner auswählen",
    pickThisFolder: "Diesen Ordner auswählen",
    needFull: "Derzeit sind nur die Ordner der App sichtbar. Verbinde Drive einmal neu, um das ganze Drive zu sehen.",
    reconnect: "Einstellungen → Google Drive",
    scope: {
      my: "Meine Ablage",
      shared: "Für mich freigegeben",
      app: "App-Ordner"
    }
  },
  lt: {
    add: "Hinzufügen",
    addPh: "Eingeben, dann Hinzufügen oder Enter",
    empty: "Noch nichts hinzugefügt.",
    tooLong: "Höchstens {max} Zeichen.",
    duplicate: "„{value}“ ist schon in der Liste.",
    limit: "Höchstens {max} möglich.",
    valueAria: "Wert {n}",
    up: "Nach oben",
    down: "Nach unten",
    remove: "{value} entfernen"
  },
  scope: {
    category: "Kategorie",
    brand: "Marke",
    all: "Alle Kategorien",
    allBrands: "Alle Marken",
    hint: "Profile, Farben und Mockup-Vorlagen arbeiten in dieser Kategorie / Marke.",
    loading: "Wird aktualisiert…"
  },
  nichePulse: {
    failed: "Quelle nicht erreichbar; bitte gleich erneut versuchen.",
    refresh: "Aktualisieren",
    loading: "Lädt…",
    empty: "Keine Ergebnisse.",
    searchEtsy: "Auf Etsy suchen",
    analyze: "Suchleiste analysieren",
    tabs: {
      trends: "Trends",
      news: "Nachrichten",
      bar: "Suchleiste"
    },
    trends: {
      title: "Heute steigende Suchen (USA)",
      hint: "Google-Trends Tagestrends (USA) mit Nachrichten. Trend auf Etsy suchen oder sehen, was Käufer dazu eintippen.",
      traffic: "{n} Suchen"
    },
    news: {
      title: "Nachrichten",
      hint: "US-Nachrichten (Google News). Thema eingeben oder wählen; aus Schlagzeilen Nischen machen.",
      go: "Nachrichten laden"
    },
    bar: {
      title: "Suchleisten-Analyse: Was tippen Käufer?",
      hint: "Sammelt Suchvorschläge für \"etsy <Begriff>\" plus a–z: häufigste Phrasen, wer sucht (Mama, Lehrer, Kinder…), welches Produkt, welche Zusätze. Etsy sperrt die eigene Vorschlagsliste, daher Googles Etsy-Suchen.",
      busy: "28 Vorschlagslisten werden gesammelt…",
      phrases: "Eingetippte Phrasen ({count})",
      hitsTitle: "In wie vielen Vorschlagslisten",
      audiences: "Wer sucht",
      products: "Welches Produkt",
      modifiers: "Zusätze (Nischen)"
    }
  },
  ideasPage: {
    title: "Ideen",
    subtitle: "Alle Ideen aus Nischenfinder und Kalender nach Stufe: neue Ideen, Ideen mit Prompt und Ideen mit Bild.",
    emptyTitle: "Noch keine Ideen",
    emptyHint: "Füge eine Nischensuche oder ein Kalender-Stichwort als Idee hinzu; sie sammeln sich hier.",
    toNiche: "Zum Nischenfinder",
    none: "Keine Ideen in dieser Stufe.",
    stages: {
      new: "Neue Ideen",
      prompt: "Prompt erstellt",
      image: "Bild erstellt"
    },
    hints: {
      new: "Noch kein Prompt. Im Prompt-Generator aus dieser Idee Prompts erstellen.",
      prompt: "Prompt fertig, noch kein Bild. Weiter mit Design erzeugen.",
      image: "Ideen mit erzeugten Bildern; bereinigen und in einen Bereich übernehmen."
    },
    promptCount: "{count} Prompts",
    imageCount: "{count} Bilder",
    actions: {
      niche: "Nischenanalyse",
      prompt: "Prompt erstellen",
      generate: "Bild erzeugen"
    }
  },
  badges: {
    tab: "Mockup-Etiketten",
    title: "Mockup-Etiketten",
    enabled: "Etiketten hinzufügen",
    hint: "Fügt Farbname und kurze Texte wie \"Made in USA\" oder \"Fast Shipping\" auf erzeugte Mockups. Texte für Etsy-Käufer auf Englisch schreiben. Farbtabellen-Mockups bekommen keinen Farbnamen.",
    showColor: "Farbnamen zeigen",
    colorPosition: "Position des Farbnamens",
    texts: "Texte (bis zu 4)",
    textsPosition: "Position der Texte",
    theme: "Stil",
    themes: {
      dark: "Dunkel",
      light: "Hell",
      accent: "Farbig"
    },
    accent: "Etikettenfarbe",
    size: "Größe",
    save: "Speichern",
    saved: "Mockup-Etiketten gespeichert; sie werden ab der nächsten Erzeugung hinzugefügt.",
    preview: "Vorschau (Beispielfarbe: Pepper)",
    off: "Aus: Es werden keine Etiketten hinzugefügt. Die Vorschau zeigt den eingeschalteten Zustand.",
    pos: {
      "top-left": "Oben links",
      "top-right": "Oben rechts",
      "bottom-left": "Unten links",
      "bottom-right": "Unten rechts",
      bottom: "Unten mittig"
    }
  }
};
