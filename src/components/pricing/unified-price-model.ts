// Fiyat tablosu girdileri icin ortak tipler ve ac/kapat yardimcisi (React yok).

export type TriState = "on" | "off" | "mixed";

export type UTField = "price" | "cost";

/** Ac/kapat hedefi: tum tablo, bir satir (1. varyasyon degeri), bir sutun (2. varyasyon degeri) veya tek hucre. */
export type ToggleTarget = {
  kind: "all" | "row" | "col" | "cell";
  a?: string;
  b?: string;
};

/** Tikla: hepsi aciksa kapat, degilse (kapali/karisik) ac. Donus = yeni etkin durumu. */
export const nextEnabled = (state: TriState): boolean => state !== "on";
