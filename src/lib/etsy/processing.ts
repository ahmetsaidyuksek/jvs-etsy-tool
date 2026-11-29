// Etsy "processing profile" (readiness state definition) okunabilir etiketi. Saf.
// Etsy v3 alanlari: min_processing_days / max_processing_days / processing_days_display_label.
// Eski ya da farkli bicim (min_processing_time + processing_time_unit) de desteklenir; deger yoksa "undefined" yazilmaz.
import type { EtsyReadinessStateDefinition } from "./types";

type T = (key: "st.readyToShip" | "st.madeToOrder" | "st.days" | "st.weeks", params?: Record<string, string | number>) => string;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

export type ProcessingRange = { min: number | null; max: number | null; unit: "days" | "weeks" };

/** Profilin gun araligi (her iki alan bicimini de okur). */
export function processingRange(def: EtsyReadinessStateDefinition): ProcessingRange {
  const d = def as EtsyReadinessStateDefinition & Record<string, unknown>;
  const minDays = num(d.min_processing_days);
  const maxDays = num(d.max_processing_days);
  if (minDays !== null || maxDays !== null) return { min: minDays, max: maxDays, unit: "days" };
  const unit = d.processing_time_unit === "weeks" ? "weeks" : "days";
  return { min: num(d.min_processing_time), max: num(d.max_processing_time), unit };
}

/** "Siparişe göre üretilir · 1-3 gün" gibi. Aralik bilinmiyorsa yalnizca tur ya da Etsy'nin kendi etiketi. */
export function processingLabel(def: EtsyReadinessStateDefinition, t: T): string {
  const kind = def.readiness_state === "ready_to_ship" ? t("st.readyToShip") : t("st.madeToOrder");
  const { min, max, unit } = processingRange(def);
  const u = unit === "weeks" ? t("st.weeks") : t("st.days");
  let range = "";
  if (min !== null && max !== null) range = min === max ? `${min} ${u}` : `${min}-${max} ${u}`;
  else if (min !== null || max !== null) range = `${min ?? max} ${u}`;
  else {
    const label = (def as { processing_days_display_label?: unknown }).processing_days_display_label;
    if (typeof label === "string" && label.trim()) range = label.trim();
  }
  return range ? `${kind} · ${range}` : kind;
}
