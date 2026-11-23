import { getUnsavedCount } from "@/lib/listings/selection-store";
import type { TFunction } from "@/lib/i18n/translate";

/** Tabloda kaydedilmemis degisiklik varsa kullaniciya sorar; devam edilebilirse true. */
export function confirmDiscardUnsaved(t: TFunction): boolean {
  if (getUnsavedCount() === 0) return true;
  return window.confirm(t("bulk.confirmLeave"));
}
