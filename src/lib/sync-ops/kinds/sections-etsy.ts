import "server-only";
import { prisma } from "@/lib/db";
import { getEtsy } from "@/lib/etsy";
import type { EtsyApi } from "@/lib/etsy/client";
import { ETSY_WRITES_ENABLED } from "@/lib/etsy/write-guard";
import { recordEtsySectionCreated } from "@/lib/repositories/sections";
import { createImportedSectionFromEtsy, linkSectionToEtsy } from "@/lib/sections/service";
import { defineSyncKind } from "../define";
import type { SyncResult } from "../types";
import { planSectionsEtsy } from "./sections-etsy-plan";

async function computePlan(api: EtsyApi) {
  const remote = await api.getShopSections(); // yalnizca GET
  const local = await prisma.section.findMany({ select: { id: true, name: true, etsySectionId: true, origin: true } });
  return planSectionsEtsy({
    local: local.map((s) => ({ ...s, origin: s.origin === "imported" ? ("imported" as const) : ("app" as const) })),
    remote: remote.map((r) => ({ id: String(r.shop_section_id), title: r.title ?? "" })),
    writesEnabled: ETSY_WRITES_ENABLED,
  });
}

export const sectionsEtsyKind = defineSyncKind({
  async plan() {
    return computePlan(await getEtsy());
  },
  async applyItems(_scope, items) {
    const api = await getEtsy();
    const res: SyncResult = { applied: 0, failed: [], warnings: [] };
    for (const it of items) {
      try {
        const p = it.payload ?? {};
        if (it.action === "link") {
          // Baglanan bolum "imported" olur: Etsy'ye yazma yok.
          if (await linkSectionToEtsy(p.sectionId!, p.etsySectionId!)) res.applied++;
          else res.failed.push({ label: it.label, error: "Bölüm artık bağlanabilir durumda değil." });
        } else if (it.action === "create" && p.etsySectionId) {
          const r = await createImportedSectionFromEtsy(p.etsySectionId, p.title ?? it.label);
          res.applied++;
          if (r.warning) res.warnings.push(`${it.label}: ${r.warning}`);
        } else if (it.action === "create" && p.target === "etsy") {
          if (!ETSY_WRITES_ENABLED) throw new Error("Etsy'ye yazma kapalı.");
          const sec = await prisma.section.findUnique({ where: { id: p.sectionId! } });
          // Sahiplik: yalnizca uygulamanin kendi, henuz bagsiz bolumu (istemci katmani da create'i bu yolla gecirir).
          if (!sec || sec.origin !== "app" || sec.etsySectionId) throw new Error("Bölüm Etsy'de oluşturulabilir durumda değil.");
          const created = await api.createShopSection(sec.name.trim());
          await recordEtsySectionCreated(sec.id, created.shop_section_id);
          res.applied++;
        }
      } catch (err) {
        res.failed.push({ label: it.label, error: err instanceof Error ? err.message.slice(0, 300) : "Bilinmeyen hata" });
      }
    }
    return res;
  },
});
