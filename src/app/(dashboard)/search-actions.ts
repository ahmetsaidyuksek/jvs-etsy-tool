"use server";

import { requireOwnerWorkspaceSession } from "@/lib/auth";
import { MIN_QUERY_LENGTH, type SearchHit } from "@/lib/search/normalize";
import { searchAll } from "@/lib/search/service";
import { tr } from "@/lib/i18n/server-errors";

export type SearchResult = { ok: true; hits: SearchHit[] } | { ok: false; error: string };

/** Genel arama (Ctrl+K): SKU, ilan, bolum, profil. Yalnizca okur. */
export async function globalSearchAction(query: string): Promise<SearchResult> {
  await requireOwnerWorkspaceSession();
  if (typeof query !== "string") return { ok: false, error: (await tr("srv.invalidRequest")) };
  const q = query.trim().slice(0, 100);
  if (q.length < MIN_QUERY_LENGTH) return { ok: true, hits: [] };
  try {
    return { ok: true, hits: await searchAll(q) };
  } catch {
    return { ok: false, error: (await tr("srv.searchFailed")) };
  }
}
