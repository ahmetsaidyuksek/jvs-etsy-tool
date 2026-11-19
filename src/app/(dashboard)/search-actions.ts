"use server";

import { requireSession } from "@/lib/auth";
import { MIN_QUERY_LENGTH, type SearchHit } from "@/lib/search/normalize";
import { searchAll } from "@/lib/search/service";

export type SearchResult = { ok: true; hits: SearchHit[] } | { ok: false; error: string };

/** Genel arama (Ctrl+K): SKU, ilan, bolum, profil. Yalnizca okur. */
export async function globalSearchAction(query: string): Promise<SearchResult> {
  await requireSession();
  if (typeof query !== "string") return { ok: false, error: "Geçersiz istek." };
  const q = query.trim().slice(0, 100);
  if (q.length < MIN_QUERY_LENGTH) return { ok: true, hits: [] };
  try {
    return { ok: true, hits: await searchAll(q) };
  } catch {
    return { ok: false, error: "Arama yapılamadı." };
  }
}
