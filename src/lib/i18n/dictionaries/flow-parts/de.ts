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
};
