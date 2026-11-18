import "server-only";
import { getPickerConfig, type PickerConfig } from "./picker";

/** Picker ayari yalnizca sunucu ortam degiskenlerinden okunur (NEXT_PUBLIC_ degil; istemci paketine girmez). */
export function serverPickerConfig(): PickerConfig | null {
  return getPickerConfig({
    apiKey: process.env.GOOGLE_PICKER_API_KEY,
    projectNumber: process.env.GOOGLE_CLOUD_PROJECT_NUMBER,
  });
}

export function isPickerConfiguredOnServer(): boolean {
  return serverPickerConfig() !== null;
}
