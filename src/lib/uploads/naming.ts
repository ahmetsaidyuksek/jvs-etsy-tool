// Tasarım dosyası adlandırma ve ton özeti. Saf fonksiyonlar; istemci ve sunucuda kullanılabilir.
import type { InkTone } from "@/lib/profiles/types";

import { DESIGN_ROLE_SUFFIX, type DesignRole } from "@/lib/design-roles";
export type { DesignRole };

const roleSuffix = (role: DesignRole): string => (role === "front" ? "" : ` - ${DESIGN_ROLE_SUFFIX[role]}`);

/**
 * Drive dosya adı: ön `CHR-0001 - 1.png`, arka `CHR-0001 - 1 - arka.png`, kol `CHR-0001 - 1 - kol.png`.
 * Uzantı küçük harfe çevrilir (baştaki nokta atılır). Ton hiçbir zaman ada girmez.
 */
export function designFileName(skuCode: string, designNumber: number, role: DesignRole, ext: string): string {
  const e = ext.replace(/^\./, "").toLowerCase();
  return `${skuCode} - ${designNumber}${roleSuffix(role)}${e ? `.${e}` : ""}`;
}

/** Var olan bir dosya adından uzantıyı (küçük harf, noktasız) alır. */
export function extensionOf(fileName: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(fileName);
  return m ? m[1].toLowerCase() : "";
}

/** SKU'nun türev tonu: tüm tasarımlar aynı tonda ise o ton, karışıksa (veya boşsa) "any". */
export function deriveSkuTone(tones: readonly InkTone[]): InkTone {
  if (tones.length === 0) return "any";
  return tones.every((t) => t === tones[0]) ? tones[0] : "any";
}

/** Kullanıcıya gösterilen ton etiketleri: hangi TİŞÖRT rengi için olduğu açıkça yazılır. */
export const INK_TONE_LABELS: Record<InkTone, string> = {
  light: "For dark t-shirts",
  dark: "For light t-shirts",
  any: "Both",
};
export const INK_TONE_HINTS: Record<InkTone, string> = {
  light: "Light ink; printed on a dark t-shirt",
  dark: "Dark ink; printed on a light t-shirt",
  any: "Both light and dark t-shirts",
};
