"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { createDrafts, DraftError } from "@/lib/mockup/create-drafts";
import { createDraftsSchema, type CreateDraftsInput, type CreateDraftsResult } from "@/lib/mockup/types";
import { prisma } from "@/lib/db";

/** Secilen tasarim x profil kombinasyonlarindan Etsy'ye gitmeyen yerel taslak ilanlar olusturur. */
export async function createDraftsAction(input: CreateDraftsInput): Promise<CreateDraftsResult> {
  await requireSession();
  const parsed = createDraftsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Geçersiz istek." };
  try {
    const outcome = await createDrafts(parsed.data);
    const niches = await prisma.design.findMany({
      where: { id: { in: parsed.data.designIds } },
      select: { nicheId: true },
      distinct: ["nicheId"],
    });
    revalidatePath("/mockup");
    revalidatePath("/bulk");
    revalidatePath("/listings");
    for (const n of niches) revalidatePath(`/niches/${n.nicheId}`);
    return { ok: true, ...outcome };
  } catch (err) {
    if (err instanceof DraftError) return { ok: false, error: err.message };
    return { ok: false, error: "Taslaklar oluşturulamadı." };
  }
}
