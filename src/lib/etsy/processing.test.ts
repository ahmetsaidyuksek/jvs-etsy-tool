import { test } from "node:test";
import assert from "node:assert/strict";
import { processingLabel, processingRange } from "./processing";
import type { EtsyReadinessStateDefinition } from "./types";

const t = (k: string) => ({ "st.readyToShip": "Hazır", "st.madeToOrder": "Siparişe göre", "st.days": "gün", "st.weeks": "hafta" })[k] ?? k;

test("processing label reads Etsy v3 day fields", () => {
  const def = { readiness_state_id: 1, readiness_state: "made_to_order", min_processing_days: 1, max_processing_days: 3, processing_days_display_label: "1-3 days" } as EtsyReadinessStateDefinition;
  assert.deepEqual(processingRange(def), { min: 1, max: 3, unit: "days" });
  assert.equal(processingLabel(def, t), "Siparişe göre · 1-3 gün");
});

test("processing label supports old fields and never prints undefined", () => {
  const old = { readiness_state_id: 2, readiness_state: "ready_to_ship", min_processing_time: 2, max_processing_time: 2, processing_time_unit: "weeks" } as EtsyReadinessStateDefinition;
  assert.equal(processingLabel(old, t), "Hazır · 2 hafta");
  const bare = { readiness_state_id: 3, readiness_state: "made_to_order" } as EtsyReadinessStateDefinition;
  assert.equal(processingLabel(bare, t), "Siparişe göre");
  const labelOnly = { readiness_state_id: 4, readiness_state: "made_to_order", processing_days_display_label: "3-5 business days" } as EtsyReadinessStateDefinition;
  assert.equal(processingLabel(labelOnly, t), "Siparişe göre · 3-5 business days");
});
