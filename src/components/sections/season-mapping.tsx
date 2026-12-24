"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveSectionSeasonAction } from "@/app/(dashboard)/sections/calendar/actions";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/types";
import { SEASON_KEYS, type SeasonKey } from "@/lib/seasons/calendar";

export type MappingRow = { id: string; name: string; code: string; season: SeasonKey | null; source: "manual" | "auto" | "none" };

type Choice = "auto" | "none" | SeasonKey;
const choiceOf = (r: MappingRow): Choice => (r.source === "manual" ? (r.season ?? "none") : "auto");

/** Bolum -> sezon eslesmesi: secim aninda kaydedilir (yalnizca yerel ayar). */
export function SeasonMapping({ rows }: { rows: MappingRow[] }) {
  const t = useT();
  const [values, setValues] = useState<Record<string, Choice>>(() => Object.fromEntries(rows.map((r) => [r.id, choiceOf(r)])));
  const [pending, start] = useTransition();
  const seasonName = (k: SeasonKey) => t(`seasons.names.${k}` as TranslationKey);

  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{t("seasons.mapping.empty")}</p>;

  function change(id: string, value: Choice) {
    const prev = values[id];
    setValues((v) => ({ ...v, [id]: value }));
    start(async () => {
      const res = await saveSectionSeasonAction({ sectionId: id, season: value });
      if (res.ok) toast.success(t("seasons.mapping.saved"));
      else {
        setValues((v) => ({ ...v, [id]: prev }));
        toast.error(t("seasons.mapping.error"));
      }
    });
  }

  return (
    <ul className="divide-y rounded-lg border" data-testid="season-mapping">
      {rows.map((r) => (
        <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm">
          <span className="min-w-40 flex-1 font-medium">
            {r.name} <span className="font-normal text-muted-foreground">({r.code})</span>
          </span>
          <select
            aria-label={`${t("seasons.mapping.season")}: ${r.name}`}
            value={values[r.id]}
            disabled={pending}
            onChange={(e) => change(r.id, e.target.value as Choice)}
            className="h-8 rounded-md border bg-background px-2 text-sm"
          >
            <option value="auto">{t("seasons.mapping.autoOption")}</option>
            <option value="none">{t("seasons.mapping.none")}</option>
            {SEASON_KEYS.map((k) => (
              <option key={k} value={k}>
                {seasonName(k)}
              </option>
            ))}
          </select>
          <span className="w-44 text-xs text-muted-foreground">
            {values[r.id] === "auto" ? (r.source === "auto" && r.season ? `${t("seasons.mapping.auto")}: ${seasonName(r.season)}` : "") : t("seasons.mapping.manual")}
          </span>
        </li>
      ))}
    </ul>
  );
}
