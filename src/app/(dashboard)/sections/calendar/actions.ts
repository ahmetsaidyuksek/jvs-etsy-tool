"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logActivity } from "@/lib/activity/log";
import { requireSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { SEASON_KEYS } from "@/lib/seasons/calendar";
import { NO_SEASON, SECTION_SEASONS_KEY, parseSectionSeasons, serializeSectionSeasons, setSectionSeason } from "@/lib/seasons/mapping";
import { getSetting, setSetting } from "@/lib/settings";

export type SeasonActionResult = { ok: true } | { ok: false; error: string };

const schema = z.object({
  sectionId: z.string().min(1).max(64),
  /** "auto" = otomatik onerilene don; "none" = sezon yok; aksi halde sezon anahtari */
  season: z.enum(["auto", NO_SEASON, ...SEASON_KEYS]),
});

/** Bolumun sezonunu Setting tablosuna (JSON) yazar. Yalnizca yerel ayar; Etsy'ye dokunmaz. */
export async function saveSectionSeasonAction(input: z.input<typeof schema>): Promise<SeasonActionResult> {
  await requireSession();
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, error: "invalid" };
  const section = await prisma.section.findUnique({ where: { id: p.data.sectionId }, select: { id: true, name: true } });
  if (!section) return { ok: false, error: "notFound" };
  const current = parseSectionSeasons(await getSetting(SECTION_SEASONS_KEY));
  const next = setSectionSeason(current, section.id, p.data.season === "auto" ? null : p.data.season);
  await setSetting(SECTION_SEASONS_KEY, serializeSectionSeasons(next));
  await logActivity({
    action: "settings.section-season",
    entityType: "section",
    entityId: section.id,
    label: `Updated season for ${section.name} → ${p.data.season}`,
    details: { season: p.data.season },
  });
  revalidatePath("/sections/calendar");
  revalidatePath("/");
  return { ok: true };
}
