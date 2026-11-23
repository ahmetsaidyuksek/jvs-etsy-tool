"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/lib/auth";
import { formatList, rowFromListing } from "@/lib/bulk/columns";
import { saveBulkRows } from "@/lib/bulk/save";
import { listListingsFull } from "@/lib/repositories/listings";

export type WizardTextItem = { id: string; title: string; tags: string[] };
export type WizardTextResult = {
  id: string;
  ok: boolean;
  /** Hata kodu ("notFound", "imported") ya da sunucunun Turkce mesaji */
  error?: string;
  /** Sunucunun normallestirdigi degerler */
  title?: string;
  tags?: string[];
  errors?: number;
  warnings?: number;
};

const itemsSchema = z
  .array(
    z.object({
      id: z.string().min(1).max(64),
      title: z.string().max(2000),
      tags: z.array(z.string().max(100)).max(50),
    }),
  )
  .min(1)
  .max(100);

/**
 * Metin adimi: secili taslak ilanlarin baslik ve etiketlerini kaydeder (mevcut Toplu Duzenle kayit mantigi: dogrulama,
 * magazadan iceri aktarilan ilanlar salt okunur, her satir bagimsiz). Etsy'ye hicbir sey gonderilmez.
 */
export async function saveWizardTextAction(items: WizardTextItem[]): Promise<{ ok: true; results: WizardTextResult[] } | { ok: false; error: string }> {
  await requireSession();
  const parsed = itemsSchema.safeParse(items);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    const listings = await listListingsFull({ ids: parsed.data.map((i) => i.id), take: 100 });
    const byId = new Map(listings.map((l) => [l.id, l]));
    const toSave: { clientKey: string; id: string; row: ReturnType<typeof rowFromListing> }[] = [];
    const results: WizardTextResult[] = [];
    for (const item of parsed.data) {
      const l = byId.get(item.id);
      if (!l) {
        results.push({ id: item.id, ok: false, error: "notFound" });
        continue;
      }
      if (l.origin === "imported") {
        results.push({ id: item.id, ok: false, error: "imported" });
        continue;
      }
      const row = rowFromListing(l);
      row.title = item.title.trim();
      row.tags = formatList(item.tags.map((t) => t.trim()).filter(Boolean));
      toSave.push({ clientKey: item.id, id: item.id, row });
    }
    if (toSave.length > 0) {
      const res = await saveBulkRows(toSave);
      if (!res.ok) return { ok: false, error: res.error };
      for (const r of res.results) {
        results.push({
          id: r.clientKey,
          ok: r.ok,
          error: r.error,
          title: r.row?.title,
          tags: r.row?.tags ? r.row.tags.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
          errors: r.readiness?.errors,
          warnings: r.readiness?.warnings,
        });
      }
      revalidatePath("/listings");
    }
    return { ok: true, results };
  } catch (err) {
    return { ok: false, error: err instanceof Error && err.message ? err.message.slice(0, 300) : "failed" };
  }
}
