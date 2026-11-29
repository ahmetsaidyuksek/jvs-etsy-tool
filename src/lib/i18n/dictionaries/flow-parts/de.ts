import type { FlowParts } from "./types";

export const flowPartsDe: FlowParts = {
  defsync: {
    label: "Beim Speichern auch auf die Entwürfe und Profile der App anwenden (abgleichen)",
    hint: "ENTWURFS-Angebote, die die App an Etsy gesendet hat oder senden wird, und alle Profile werden mit diesen Werten aktualisiert; alte Werte im Etsy-Entwurf werden beim nächsten Senden ersetzt. Aus dem Shop importierte und aktive Angebote bleiben unberührt.",
    applied: "Gespeichert und abgeglichen: {listings} Entwürfe, {profiles} Profile ({dirty} Entwürfe werden beim nächsten Senden auf Etsy aktualisiert).",
  },
  droots: {
    "title": "Funktionsordner",
    "intro": "Für jede Funktion mit eigenem Drive-Ordner kannst du einen eigenen Stammordner wählen. Ohne Auswahl wird der Standard-Unterordner im Hauptordner verwendet. Es werden keine Dateien gelöscht.",
    "kinds": {
      "designs": "Designs (Bereiche)",
      "profiles": "Profile",
      "mockupLibrary": "Mockup-Vorlagen",
      "backups": "Sicherungen"
    },
    "designsHint": "Hauptordner: oben mit \"Ordner wählen\" ändern",
    "default": "Standard: {root} / {name}",
    "pick": "Ordner wählen",
    "pickTitle": "Ordner für {kind} wählen",
    "useDefault": "Standard verwenden",
    "dialogTitle": "Ordner ändern",
    "dialogBody": "{kind} wird ab jetzt im Ordner \"{name}\" gespeichert.",
    "moveLabel": "Vorhandene Dateien/Ordner in diesen Ordner verschieben",
    "moveHint": "Bei Profilen wird jeder Profilordner verschoben, bei Mockup-Vorlagen jede Datei. Nichts wird gelöscht; ohne Haken bleiben alte Elemente, wo sie sind.",
    "set": "Ordner festgelegt: {name} ({moved} Elemente verschoben)",
    "failed": "{count} Elemente konnten nicht verschoben werden; unter Zustand und Sync erneut versuchen.",
    "reset": "Zurück zum Standardordner"
  },
  ctlg: {
    "title": "Katalog",
    "subtitle": "Die Rohlinge, die du verkaufst oder verkaufen wirst: Kategorie → Marke → Modell. Sieh die Größen jedes Modells und füge die Farben selbst hinzu; hier bereitest du Mockup-Vorlagen-Farben und neue Profile vor.",
    "categoriesAria": "Katalogkategorien",
    "cat": {
      "clothing": "Bekleidung",
      "gangSheet": "DTF Gang Sheet",
      "jewelry": "Schmuck",
      "yardSign": "Gartenschild",
      "ornament": "Ornament",
      "drinkware": "Tassen und Becher",
      "bag": "Taschen",
      "wallArt": "Wandbilder",
      "hat": "Mützen und Caps",
      "doormat": "Fußmatten"
    },
    "jewelryEmptyTitle": "Die Schmuck-Kategorie ist noch leer",
    "jewelryEmpty": "Schmuckprodukte fügen wir gemeinsam Schritt für Schritt hinzu.",
    "emptyTitle": "Keine Modelle in dieser Kategorie",
    "empty": "Sag mir einfach, welche Modelle hinzukommen sollen.",
    "filters": {
      "brand": "Marke",
      "all": "Alle",
      "kind": "Art",
      "colorBlast": "Color Blast",
      "audience": "Für",
      "search": "Modell suchen (z. B. 1717, Hoodie, Baby Tee)"
    },
    "genericBrand": "Allgemein",
    "kind": {
      "tee": "Kurzarm-T-Shirt",
      "longSleeve": "Langarm-T-Shirt",
      "pocketTee": "T-Shirt mit Tasche",
      "tank": "Tanktop",
      "vneck": "V-Ausschnitt",
      "babyTee": "Baby Tee",
      "crop": "Crop",
      "raglan": "Raglan",
      "polo": "Polo",
      "crewneck": "Sweatshirt",
      "hoodie": "Hoodie",
      "zipHoodie": "Zip-Hoodie / Jacke",
      "quarterZip": "Half Zip",
      "sweatpants": "Jogginghose",
      "sweatShorts": "Sweatshorts",
      "shorts": "Shorts",
      "onesie": "Baby-Body",
      "gangSheet": "Gang Sheet",
      "yardSign": "Schild",
      "ornament": "Ornament",
      "mug": "Tasse",
      "tumbler": "Thermobecher",
      "glass": "Glasdose",
      "tote": "Stofftasche",
      "otherBag": "Tasche",
      "canvas": "Leinwand",
      "poster": "Poster",
      "framedPoster": "Gerahmtes Poster",
      "cap": "Cap",
      "trucker": "Trucker Cap",
      "beanie": "Beanie",
      "doormat": "Fußmatte"
    },
    "aud": {
      "adult": "Erwachsene",
      "unisex": "Unisex",
      "women": "Damen",
      "men": "Herren",
      "kids": "Kinder",
      "boy": "Jungen",
      "girl": "Mädchen",
      "baby": "Baby"
    },
    "audience": {
      "unisex": "Erwachsene unisex",
      "women": "Damen",
      "men": "Herren",
      "youth": "Jugend",
      "toddler": "Kleinkind",
      "baby": "Baby"
    },
    "count": "{count} Modelle",
    "noMatch": "Keine Modelle passen zu diesen Filtern.",
    "noColors": "Keine Farben",
    "sizesTypical": "(typischer Bereich; auf der Markenseite prüfen)",
    "colorsNote": "Du fügst die Farben hinzu: Beim Tippen des Namens werden Farbcode und Ton automatisch gewählt, du kannst sie manuell ändern. Farbpunkte dienen nur der Anzeige.",
    "colors": {
      "added": "{added} Farben hinzugefügt, {skipped} waren schon vorhanden.",
      "newLabel": "Farbname",
      "newPlaceholder": "z. B. Pepper oder Black, White, Navy",
      "addMany": "{count} Farben hinzufügen",
      "newHint": "Füge mehrere Farben durch Kommas oder Zeilen getrennt auf einmal ein; Farbcode und Ton werden dann für jeden Namen automatisch gewählt.",
      "copyLabel": "Farben eines anderen Modells kopieren",
      "copyRun": "Farben kopieren",
      "deleted": "{count} Farben gelöscht.",
      "deleteSelected": "Auswahl löschen",
      "empty": "Dieses Modell hat noch keine Farben. Oben hinzufügen.",
      "toggleShade": "Ton wechseln (hell/dunkel)"
    }
  },
  notify: {
    "title": "Benachrichtigungen",
    "description": "Einrichtungsschritte und letzte Ereignisse",
    "aria": "Benachrichtigungen",
    "ariaCount": "Benachrichtigungen ({count} neu oder fehlend)",
    "tabs": {
      "notifications": "Benachrichtigungen",
      "setup": "Einrichtung"
    },
    "loading": "Wird geladen…",
    "empty": "Noch keine Benachrichtigungen. Neue Bestellungen, Sync-Ergebnisse und Fehler erscheinen hier.",
    "readAll": "Alle als gelesen markieren",
    "clear": "Leeren",
    "optional": "(optional)",
    "setupProgress": "{done}/{total} Schritte erledigt",
    "kinds": {
      "sale": {
        "title": "Neue Bestellung {total}",
        "body": "{items} Artikel · {title}"
      },
      "listingsNew": {
        "title": "{count} neue Angebote von Etsy",
        "body": "Neue Angebote im Shop gefunden und importiert (nur lesen)."
      },
      "listingsChanged": {
        "title": "{count} Angebote auf Etsy geändert",
        "body": "Die Änderungen wurden in die App übernommen."
      },
      "listingsMissing": {
        "title": "{count} Angebote auf Etsy nicht gefunden",
        "body": "Evtl. gelöscht oder abgelaufen; unter Zustand und Sync prüfen."
      },
      "pushFailed": {
        "title": "Senden an Etsy fehlgeschlagen: {name}",
        "body": "{error}"
      },
      "syncIssues": {
        "title": "Sync-Prüfung: {issues} Probleme, {errors} Fehler",
        "body": "Nächtliche Prüfung; unter Zustand und Sync abgleichen."
      },
      "backupFailed": {
        "title": "Drive-Sicherung fehlgeschlagen",
        "body": "{message}"
      },
      "draftsSent": {
        "title": "{count} Entwürfe an Etsy gesendet",
        "body": "Aus dem Ablauf Angebote erstellen; vor dem Veröffentlichen auf Etsy prüfen."
      }
    },
    "setup": {
      "etsyConnected": {
        "title": "Etsy-Shop verbinden",
        "hint": "Einstellungen → Etsy-Verbindung. Nötig zum Lesen von Angeboten und Senden von Entwürfen."
      },
      "driveConnected": {
        "title": "Google Drive verbinden",
        "hint": "Designs, Mockups und Sicherungen liegen in Drive."
      },
      "driveRoot": {
        "title": "Drive-Hauptordner wählen",
        "hint": "Stammordner für Designs (Bereiche)."
      },
      "pickerConfigured": {
        "title": "Drive-Ordnerauswahl einrichten",
        "hint": "Picker-API-Schlüssel, um Ordner aus Drive zu wählen."
      },
      "cronSecret": {
        "title": "CRON_SECRET für nächtliche Aufgaben setzen",
        "hint": "Nächtliche Sync-Prüfung, Bestellhinweise und Bereinigung laufen damit."
      },
      "shipping": {
        "title": "Standard-Versandprofil",
        "hint": "Einstellungen → Standard-Angebotseinstellungen."
      },
      "returnPolicy": {
        "title": "Standard-Rückgaberichtlinie",
        "hint": "Einstellungen → Standard-Angebotseinstellungen."
      },
      "readiness": {
        "title": "Standard-Bearbeitungszeit",
        "hint": "Einstellungen → Standard-Angebotseinstellungen (Processing-Profil)."
      },
      "taxonomy": {
        "title": "Standard-Etsy-Kategorie",
        "hint": "Einstellungen → Standard-Angebotseinstellungen."
      },
      "section": {
        "title": "Ersten Bereich anlegen",
        "hint": "Designs werden in Bereiche (Drive-Ordner) hochgeladen."
      },
      "profile": {
        "title": "Mindestens ein aktives Profil",
        "hint": "Profil = Produkt, Größen, Farben, Preis; Angebote entstehen aus Profilen."
      },
      "mockupTemplate": {
        "title": "Mockup-Vorlage hochladen",
        "hint": "Ein leeres Produktfoto pro Farbe; die Mockup-Erstellung nutzt sie."
      },
      "catalogColors": {
        "title": "Modellfarben im Katalog hinzufügen",
        "hint": "Füge den genutzten Modellen ihre Farben hinzu; Profil- und Vorlagenfarben entstehen daraus."
      }
    }
  },
  gen: {
    "stepPick": "Designs wählen",
    "subtitle": "Bereiche der Designs, die du in Drive hochgeladen hast. Wähle einen Bereich: Designs ohne Angebot sind vorausgewählt; dann werden Mockups erstellt, Titel und Tags automatisch gefunden und Entwürfe an Etsy gesendet.",
    "search": "Bereiche suchen",
    "onlyUnlisted": "Nur ohne Angebot ({count})",
    "summary": "{sections} Bereiche mit Designs · {unlisted} Designs ohne Angebot",
    "uploadNew": "Neue Designs hochladen",
    "driveMissing": "Google Drive ist nicht verbunden; für Vorschauen und Mockups in den Einstellungen verbinden.",
    "noSections": "Noch keine Bereiche. Lade zuerst deine Designs hoch.",
    "noMatch": "Keine Bereiche passen zur Suche.",
    "ready": "{count} Designs",
    "unlisted": "{count} ohne Angebot",
    "allListed": "Alle gelistet",
    "emptySection": "In diesem Bereich sind keine Designs hochgeladen; ein Klick öffnet den Upload.",
    "openUnlisted": "Öffnet mit den Designs ohne Angebot ausgewählt.",
    "openAll": "Alle Designs sind gelistet; du kannst sie trotzdem mit neuen Profilen listen.",
    "autoTitle": "Automatischer Titel und Tags",
    "autoHint": "Aus dem Bereichsnamen wird eine Suchphrase gebildet; die meistgenutzten Tags und Titelphrasen dieser Nische auf Etsy (Nischenfinder, nur lesen) und deine Tag-Bibliothek werden kombiniert. Keine KI; du kannst das Ergebnis bearbeiten, ohne Speichern ändert sich nichts.",
    "autoRunAll": "Für alle finden ({count})",
    "autoRunSelected": "Für Auswahl finden ({count})",
    "autoTagsOnly": "Nur Tags ergänzen",
    "autoApplied": "Titel und Tags für {count} Angebote vorgeschlagen; prüfen und speichern.",
    "autoDone": "{count} Angebote ausgefüllt ({etsy} mit Etsy-Konkurrenzdaten).",
    "autoLibraryOnly": "Etsy-Suche nicht möglich; nur Bereichsname und Tag-Bibliothek verwendet.",
    "autoFailed": "Automatische Titel/Tags konnten nicht gefunden werden.",
    "saveSend": "Speichern und Entwürfe an Etsy senden"
  },
};
