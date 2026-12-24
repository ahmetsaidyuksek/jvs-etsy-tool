import "server-only";
// Sunucu eylemlerinin kullaniciya gosterilen mesajlari: istekteki dile gore getT() ile cevrilir (anahtar + istemci degisikligi gerekmez).
import { getT } from "./server";
import { WorkspaceShopError, WORKSPACE_SHOP_ERROR_KEYS } from "@/lib/workspace";
import { DEFAULT_T } from "./default-t";
import type { TranslateVars } from "./translate";
import type { TranslationKey } from "./types";

/** Anahtari istek diline cevirir. */
export async function tr(key: TranslationKey, vars?: TranslateVars): Promise<string> {
  const { t } = await getT();
  return t(key, vars);
}

/**
 * Yakalanan hatayi kullaniciya gosterilecek metne cevirir: varsayilan "Etsy bagli degil" mesaji cevrilir,
 * diger hata mesajlari (disaridan gelen ya da dogrulayicilardan) oldugu gibi, mesaj yoksa `fallbackKey` cevirisi kullanilir.
 */
export async function serverError(err: unknown, fallbackKey: TranslationKey, max = 300): Promise<string> {
  if (err instanceof WorkspaceShopError) {
    return tr(WORKSPACE_SHOP_ERROR_KEYS[err.code]);
  }
  if (err instanceof Error && err.message) {
    if (err.name === "EtsyNotConnectedError" && err.message === DEFAULT_T("srv.etsyNotConnected")) return tr("srv.etsyNotConnected");
    return err.message.slice(0, max);
  }
  return tr(fallbackKey);
}
