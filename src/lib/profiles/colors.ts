import type { ColorOption, InkTone } from "./types";

/**
 * Tasarimin murekkep tonuna uygun renkleri secer.
 * "light" (acik murekkep) -> yalnizca KOYU kiyafetler; "dark" (koyu murekkep) -> yalnizca ACIK kiyafetler;
 * "any" -> hepsi.
 */
export function compatibleColors<T extends ColorOption>(colors: readonly T[], inkTone: InkTone | string): T[] {
  if (inkTone === "light") return colors.filter((c) => c.shade === "dark");
  if (inkTone === "dark") return colors.filter((c) => c.shade === "light");
  return [...colors];
}
