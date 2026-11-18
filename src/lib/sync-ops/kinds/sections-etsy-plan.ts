// Bolumler <-> Etsy: SAF planlama (veri enjekte edilir; Etsy/Drive/DB erisimi yok).
import { buildPlan, type SyncPlan, type SyncPlanItem } from "../types";

export type LocalSectionLite = {
  id: string;
  name: string;
  etsySectionId: string | null;
  origin: "app" | "imported";
};
export type RemoteSectionLite = { id: string; title: string };

const norm = (s: string) => s.trim().toLowerCase();

export function planSectionsEtsy(input: {
  local: LocalSectionLite[];
  remote: RemoteSectionLite[];
  /** ETSY_WRITES_ENABLED */
  writesEnabled: boolean;
}): SyncPlan {
  const { local, remote, writesEnabled } = input;
  const items: SyncPlanItem[] = [];
  const warnings: string[] = [];

  const byEtsyId = new Map(local.filter((s) => s.etsySectionId).map((s) => [s.etsySectionId!, s]));
  const unlinkedByTitle = new Map<string, LocalSectionLite>();
  for (const s of local) if (!s.etsySectionId && !unlinkedByTitle.has(norm(s.name))) unlinkedByTitle.set(norm(s.name), s);
  const matchedLocal = new Set<string>();
  const remoteIds = new Set(remote.map((r) => r.id));

  for (const r of remote) {
    const title = r.title.trim();
    const linked = byEtsyId.get(r.id);
    if (linked) {
      matchedLocal.add(linked.id);
      if (linked.name.trim() !== title) {
        // Etsy'de yeniden adlandirma yok (istemcide update-section yontemi yok); yalnizca bilgi.
        items.push({
          id: `title:${linked.id}`,
          action: "update",
          label: linked.name,
          detail: `Etsy'deki ad "${title}". Ad farkı yalnızca bilgi: Etsy'de bölüm adı değiştirilmez, yerel ad korunur.`,
          informational: true,
        });
      } else {
        items.push({ id: `ok:${linked.id}`, action: "unchanged", label: linked.name, detail: "Etsy ile eşli." });
      }
      continue;
    }
    if (!title) continue;
    const match = unlinkedByTitle.get(norm(title));
    if (match) {
      unlinkedByTitle.delete(norm(title));
      matchedLocal.add(match.id);
      items.push({
        id: `link:${match.id}:${r.id}`,
        action: "link",
        label: match.name,
        detail: `Etsy bölümü "${title}" ile bağlanır. Bölüm "içe aktarılan" sayılır: Etsy'de değiştirilemez.`,
        payload: { sectionId: match.id, etsySectionId: r.id },
      });
      continue;
    }
    items.push({
      id: `create-local:${r.id}`,
      action: "create",
      label: title,
      detail: "Etsy'de var, uygulamada yok: yerel bölüm oluşturulur (Etsy'ye yazılmaz).",
      payload: { etsySectionId: r.id, title },
    });
  }

  // Etsy ile eslesmeyen yerel bolumler
  const createdTitles = new Set<string>();
  let blockedByWrites = 0;
  for (const s of local) {
    if (matchedLocal.has(s.id)) continue;
    if (s.etsySectionId) {
      // Etsy kimligi var ama magazada yok. DB'de "eksik" alani yok; yalnizca bilgi (hicbir sey degismez/silinmez).
      if (!remoteIds.has(s.etsySectionId)) {
        items.push({
          id: `missing:${s.id}`,
          action: "mark-missing",
          label: s.name,
          detail: `Etsy bölümü #${s.etsySectionId} mağazada bulunamadı. Uygulama hiçbir şeyi değiştirmez.`,
          informational: true,
        });
      }
      continue;
    }
    if (s.origin !== "app") {
      items.push({
        id: `missing:${s.id}`,
        action: "mark-missing",
        label: s.name,
        detail: "İçe aktarılan bölüm Etsy'de bulunamadı; Etsy'ye hiçbir zaman yazılmaz.",
        informational: true,
      });
      continue;
    }
    // origin "app", bagsiz, Etsy'de ayni adli yok -> Etsy'de olustur
    if (!writesEnabled) {
      blockedByWrites++;
      continue;
    }
    if (createdTitles.has(norm(s.name))) {
      warnings.push(`"${s.name}" aynı adlı başka bir bölümle çakışıyor; Etsy'de yinelenmemesi için atlandı.`);
      continue;
    }
    createdTitles.add(norm(s.name));
    items.push({
      id: `create-etsy:${s.id}`,
      action: "create",
      label: s.name,
      detail: "Uygulamada var, Etsy'de yok: Etsy'de yeni bölüm oluşturulur.",
      payload: { sectionId: s.id, target: "etsy" },
    });
  }
  if (blockedByWrites > 0) {
    warnings.push(`${blockedByWrites} yerel bölüm Etsy'de oluşturulabilirdi ancak Etsy'ye yazma şu an kapalı; atlandı.`);
  }

  return buildPlan("sections-etsy", "Bölümler ↔ Etsy", items, warnings);
}
