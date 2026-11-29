import type { FlowParts } from "./types";

export const flowPartsDe: FlowParts = {
  defsync: {
    label: "Beim Speichern auch auf die Entwürfe und Profile der App anwenden (abgleichen)",
    hint: "ENTWURFS-Angebote, die die App an Etsy gesendet hat oder senden wird, und alle Profile werden mit diesen Werten aktualisiert; alte Werte im Etsy-Entwurf werden beim nächsten Senden ersetzt. Aus dem Shop importierte und aktive Angebote bleiben unberührt.",
    applied: "Gespeichert und abgeglichen: {listings} Entwürfe, {profiles} Profile ({dirty} Entwürfe werden beim nächsten Senden auf Etsy aktualisiert).",
  },
};
