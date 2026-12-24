"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAccountSession } from "@/lib/auth";
import { scopeCookieName } from "@/lib/scope/service";

/** Calisma kapsamini (Tur + Marka) kaydeder; bos = tumu. */
export async function setScopeAction(categoryId: string, brandId: string): Promise<{ ok: boolean }> {
  await requireAccountSession();
  const p = z.object({ categoryId: z.string().max(64), brandId: z.string().max(64) }).safeParse({ categoryId, brandId });
  if (!p.success) return { ok: false };
  (await cookies()).set(await scopeCookieName(), JSON.stringify(p.data), { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 24 * 365 });
  revalidatePath("/profiles");
  revalidatePath("/colors");
  revalidatePath("/mockup-templates");
  return { ok: true };
}
