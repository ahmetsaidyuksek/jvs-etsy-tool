import type { FlowParts } from "./types";

export const flowPartsDe: FlowParts = {
  defsync: {
    label: "Beim Speichern auch auf die Entwürfe und Profile der App anwenden (abgleichen)",
    hint: "ENTWURFS-Angebote, die die App an Etsy gesendet hat oder senden wird, und alle Profile werden mit diesen Werten aktualisiert; alte Werte im Etsy-Entwurf werden beim nächsten Senden ersetzt. Aus dem Shop importierte und aktive Angebote bleiben unberührt.",
    applied: "Gespeichert und abgeglichen: {listings} Entwürfe, {profiles} Profile ({dirty} Entwürfe werden beim nächsten Senden auf Etsy aktualisiert)."
  },
  droots: {
    title: "Funktionsordner",
    intro: "Für jede Funktion mit eigenem Drive-Ordner kannst du einen eigenen Stammordner wählen. Ohne Auswahl wird der Standard-Unterordner im Hauptordner verwendet. Es werden keine Dateien gelöscht.",
    kinds: {
      designs: "Designs (Bereiche)",
      profiles: "Profile",
      mockupLibrary: "Mockup-Vorlagen",
      backups: "Sicherungen",
      studio: "Designstudio"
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
    reset: "Zurück zum Standardordner"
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
    subtitle: "Bereiche der Designs, die du in Drive hochgeladen hast. Wähle einen Bereich: Designs ohne Angebot sind vorausgewählt; dann werden Mockups erstellt, Titel und Tags automatisch gefunden und Entwürfe an Etsy gesendet.",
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
    emptySection: "In diesem Bereich sind keine Designs hochgeladen; ein Klick öffnet den Upload.",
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
    subtitle: "Du fügst die Produkte hinzu, die du verkaufst: zuerst die Hauptarten (Bekleidung, DTF Gang Sheet, Schmuck…), darin die Marken, unter den Marken die Modelle und die Farben jedes Modells. Profile und Mockup-Vorlagen-Farben entstehen hier.",
    backToBrands: "Marken in {name}",
    noColors: "Keine Farben",
    colorsNote: "Du fügst die Farben hinzu: Beim Tippen des Namens werden Farbcode und Ton automatisch gewählt, du kannst sie manuell ändern. Farbpunkte dienen nur der Anzeige.",
    filters: {
      brand: "Marke",
      all: "Alle",
      kind: "Art",
      audience: "Für",
      search: "Modell suchen"
    },
    cats: {
      newLabel: "Neue Hauptart",
      newPlaceholder: "z. B. Bekleidung, DTF Gang Sheet, Schmuck",
      add: "Hauptart hinzufügen",
      quick: "Schnell hinzufügen:",
      empty: "Der Katalog ist leer. Füge oben deine erste Hauptart hinzu (z. B. Bekleidung) und öffne sie, um Marken und Modelle hinzuzufügen.",
      counts: "{brands} Marken · {models} Modelle",
      added: "Hauptart hinzugefügt: {name}",
      rename: "{name} umbenennen",
      delete: "Hauptart {name} löschen",
      confirmDelete: "Hauptart \"{name}\" löschen? Ihre {brands} Marken, {models} Modelle und deren Farben werden ebenfalls gelöscht. Profile mit diesen Modellen verlieren die Modellauswahl. Nicht rückgängig zu machen.",
      deleted: "Hauptart gelöscht: {name}",
      heading: "Hauptarten"
    },
    brands: {
      newLabel: "Neue Marke",
      newPlaceholder: "z. B. Comfort Colors, Gildan, Bella+Canvas",
      add: "Marke hinzufügen",
      added: "Marke hinzugefügt: {name}",
      empty: "In dieser Hauptart gibt es noch keine Marken. Oben hinzufügen.",
      rename: "{name} umbenennen",
      delete: "Marke {name} löschen",
      confirmDelete: "Marke \"{name}\" löschen? Ihre {models} Modelle und deren Farben werden ebenfalls gelöscht. Nicht rückgängig zu machen.",
      deleted: "Marke gelöscht: {name}",
      renameShort: "Marke umbenennen",
      deleteShort: "Marke löschen"
    },
    model: {
      add: "Modell hinzufügen",
      empty: "Keine Modelle in dieser Marke.",
      addTitle: "Neues Modell für {brand}",
      editTitle: "Modell bearbeiten",
      hint: "Nur der Name ist Pflicht. Größen werden beim Erstellen eines Profils zur Size-Variation; die Maßtabelle kommt mit dem Code {size_chart} in die Beschreibung.",
      code: "Modellcode",
      name: "Modellname",
      namePh: "z. B. Heavyweight Adult Tee",
      kind: "Art",
      kindPh: "z. B. Kurzarm-T-Shirt",
      audience: "Für",
      audiencePh: "z. B. Unisex",
      sizes: "Größen / Maße (durch Kommas getrennt)",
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
      confirmDelete: "Modell \"{name}\" und seine {colors} Farben löschen? Nicht rückgängig zu machen.",
      deleted: "Modell gelöscht",
      pickBrand: "Wähle zuerst oben eine Marke."
    },
    err: {
      name: "Der Name muss 1-{max} Zeichen lang sein.",
      exists: "\"{name}\" gibt es schon.",
      notFound: "Eintrag nicht gefunden."
    },
    colors: {
      added: "{added} Farben hinzugefügt, {skipped} waren schon vorhanden.",
      newLabel: "Farbname",
      newPlaceholder: "z. B. Pepper oder Black, White, Navy",
      addMany: "{count} Farben hinzufügen",
      newHint: "Füge mehrere Farben durch Kommas oder Zeilen getrennt auf einmal ein; Farbcode und Ton werden dann für jeden Namen automatisch gewählt.",
      copyLabel: "Farben eines anderen Modells kopieren",
      copyRun: "Farben kopieren",
      deleted: "{count} Farben gelöscht.",
      deleteSelected: "Auswahl löschen",
      empty: "Dieses Modell hat noch keine Farben. Oben hinzufügen.",
      toggleShade: "Ton wechseln (hell/dunkel)"
    },
    pickType: "Wähle links eine Hauptart oder füge eine neue hinzu",
    rename: "Umbenennen",
    delete: "Löschen",
    allBrands: "Alle Marken"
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
      subtitle: "Erzeuge mit Gemini aus einer Nische oder Suchphrase druckfertige T-Shirt-Design-Prompts, die auf Etsy verkaufen. Bearbeiten, auswählen und an Designs erzeugen senden.",
      formTitle: "Prompts erzeugen",
      formHint: "Textmodell: {model}. Kosten pro Prompt sind winzig (10 Prompts ≈ $0.004).",
      keyword: "Nische / Suchphrase",
      keywordPh: "z. B. teacher valentine, retro mama, dog dad",
      keywordRequired: "Gib eine Nische oder Phrase ein.",
      count: "Anzahl",
      spec: "Set / Personalisierung",
      noSpec: "Keine (Einzeldesign)",
      styles: "Stile (leer = Modell wählt)",
      audience: "Für",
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
      empty: "Noch keine Prompts. Oben erzeugen oder gesammelt aus Nischenfinder → Merkliste.",
      generated: "{count} Bilder",
      text: "Text",
      textPh: "Text im Design (leer = ohne Text)"
    },
    bulk: {
      title: "Prompts gesammelt",
      perIdea: "Pro Nische",
      run: "{count} Prompts erzeugen",
      done: "{count} Prompts erzeugt ({ideas} Nischen).",
      fromNiche: "Prompts für diese Nische erzeugen"
    },
    gen: {
      subtitle: "Erzeuge Designs aus ausgewählten Prompts mit Gemini (Nano Banana). Helle, dunkle und neutrale Varianten entstehen durch Umfärben desselben Designs; Bilder werden im Drive-Ordner Designstudio gespeichert.",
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
      samplesN: "{count} Beispiele",
      withSamples: "Auch Versionen mit Beispielnamen erzeugen",
      withSamplesHint: "Personalisierbare Designs werden zuerst als Vorlagen mit Platzhaltern (NAME, YEAR…) erzeugt; dann werden die Platzhalter in der Vorlage jeder Variante durch die Beispielwerte der Set-Definition ersetzt (gleiche Schrift, Farbe und Position). Für Mockups und Angebotsfotos.",
      jobsSplit: "{templates} Vorlagen + {samples} Versionen mit Beispielnamen"
    },
    clean: {
      subtitle: "Entferne den flachen Hintergrund erzeugter Designs, beseitige Flecken und Rauschen, schneide den Rand zu (wie beim Zuschneiden). Alles im Browser und kostenlos; optional Hintergrund mit remove.bg / Photoroom API entfernen. Dann als SKU in einen Bereich übernehmen.",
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
      apiRun: "Mit {provider} entfernen ({count})",
      kind: {
        all: "Alle",
        templates: "Vorlagen",
        samples: "Mit Beispielnamen"
      }
    },
    spec: {
      subtitle: "Definiere mehrteilige (vorne + hinten + Ärmel…) und personalisierbare (Name, Jahr, eigener Text…) Designs. Der Prompt-Generator schreibt Prompts pro Teil und lässt Textbereiche frei; die Käuferanleitung kannst du in die Etsy-Personalisierung kopieren.",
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
      samplesHint: "Jedes Set ersetzt die Platzhalter der Vorlage ({placeholders}) und wird als eigenes Design erzeugt (in heller, dunkler und neutraler Variante). Für realistische Beispiele in Mockups und Angebotsfotos.",
      samplesCost: "Jedes Beispiel-Set bedeutet eine weitere Bilderzeugung pro Variante ({count} Sets)."
    },
    price: {
      subtitle: "APIs und Preise für Designerzeugung, Prompts und Hintergrund-/Fleckenbereinigung (offizielle Seiten am {date}; können sich ändern).",
      status: "Gemini-Status",
      geminiOn: "Verbunden (GEMINI_API_KEY gesetzt)",
      geminiOff: "Kein Schlüssel",
      spent: "Geschätzte Ausgaben, letzte 30 Tage",
      images: "{count} Bilder",
      example: "Beispiel: 100 Designs × 2 Varianten, Nano Banana 2.1, 2K",
      imageTitle: "Gemini-Bildmodelle (pro Bild)",
      imageHint: "Kein kostenloses Kontingent. Batch kostet etwa die Hälfte, Ergebnisse kommen aber erst nach Stunden; die App erzeugt sofort.",
      model: "Modell",
      batch: "Batch",
      note: "Hinweis",
      until: "bis {date}",
      source: "Quelle:",
      textTitle: "Textmodelle für Prompts (pro 1 Mio. Tokens)",
      textHint: "Eine Prompt-Erzeugung braucht einige tausend Tokens; die Kosten liegen im Bruchteil eines Cents.",
      input: "Eingabe",
      output: "Ausgabe",
      freeTier: "Kostenloses Kontingent",
      yes: "Ja",
      no: "Nein",
      cleanTitle: "Hintergrundentfernung, Fleckenbereinigung, Zuschneiden",
      cleanHint: "Die eigene Bereinigung der App ist kostenlos. Externe APIs für komplexe Hintergründe oder KI-Qualität.",
      service: "Dienst",
      what: "Funktion",
      price: "Preis",
      inApp: "In der App",
      active: "Aktiv",
      needsKey: "Schlüssel nötig",
      notIntegrated: "Nicht angebunden (kann ergänzt werden)",
      disclaimer: "Preise aus Drittanbieter- und offiziellen Quellen; vor dem Kauf die Seite des Anbieters prüfen."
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
      invalid: "Ungültige Anfrage.",
      noSample: "Das Set dieses Prompts hat kein solches Beispiel-Set.",
      noTemplate: "Erzeuge zuerst die Platzhalter-Vorlage dieser Variante."
    }
  }
};
