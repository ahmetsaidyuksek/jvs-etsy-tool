// Tasarim yerleri (baski rolleri) ve mockup yonu: SAF modul (istemci + sunucu).
// Degerler sabit kimliklerle saklanir (front, back, pocket...); ekranda secili dilde gosterilir (ctlg.place.*, ctlg.angle.*).
import { DESIGN_ROLES, type DesignRole } from "../design-roles";

/** Gosterim sirasi: gogus, sirt, cep, yaka, omuzlar (kisa kol), kollar (uzun kol). */
export const PLACE_ORDER: readonly DesignRole[] = ["front", "back", "pocket", "collar", "shoulder_right", "shoulder_left", "sleeve", "sleeve_right_inner", "sleeve_left_outer", "sleeve_left_inner"];

export type GarmentShape = "short" | "long" | "bottom";

/** Modelin turu/adindan giysi bicimi: uzun kol (long sleeve, sweatshirt, hoodie), alt giyim (sort, pantolon) ya da kisa kol. */
export function garmentShape(kind: string, name = ""): GarmentShape {
  const s = `${kind} ${name}`.toLowerCase();
  if (/\bshorts?\b|şort|jogger|pant|pantolon|legging/.test(s) && !/short[ -]sleeve/.test(s)) return "bottom";
  if (/long[ -]sleeve|longsleeve|uzun kol|sweat|hood|crewneck|crew neck|jacket|ceket|kapüşon/.test(s)) return "long";
  return "short";
}

const SHAPE_PLACES: Record<GarmentShape, readonly DesignRole[]> = {
  short: ["front", "back", "pocket", "collar", "shoulder_right", "shoulder_left"],
  long: ["front", "back", "pocket", "collar", "sleeve", "sleeve_right_inner", "sleeve_left_outer", "sleeve_left_inner"],
  bottom: ["front", "back", "pocket"],
};

/** Modelde secilebilecek tasarim yerleri (kisa kolda omuzlar, uzun kolda kol ic/dis; altta yalnizca on/arka/cep). */
export function placesForModel(kind: string, name = ""): DesignRole[] {
  return [...SHAPE_PLACES[garmentShape(kind, name)]];
}

/** Eski metin degerleri (On, Arka, Sag Kol...) ve kimlikler -> rol kimlikleri (sirali, tekrarsiz). */
const LEGACY: Record<string, DesignRole> = {
  "ön": "front", "on": "front", "göğüs": "front", "gogus": "front", chest: "front", front: "front",
  arka: "back", "sırt": "back", sirt: "back", back: "back",
  cep: "pocket", pocket: "pocket",
  yaka: "collar", ense: "collar", "yaka / ense": "collar", collar: "collar", neck: "collar",
  "sağ omuz": "shoulder_right", "sag omuz": "shoulder_right",
  "sol omuz": "shoulder_left",
  "sağ kol": "sleeve", "sağ kol dış": "sleeve", "sag kol": "sleeve", "sağ kol dışı": "sleeve",
  "sağ kol iç": "sleeve_right_inner", "sağ kol içi": "sleeve_right_inner",
  "sol kol": "sleeve_left_outer", "sol kol dış": "sleeve_left_outer", "sol kol dışı": "sleeve_left_outer",
  "sol kol iç": "sleeve_left_inner", "sol kol içi": "sleeve_left_inner",
};
export function toPlacementRoles(list: readonly string[]): DesignRole[] {
  const out = new Set<DesignRole>();
  for (const raw of list) {
    const v = raw.trim();
    if ((DESIGN_ROLES as readonly string[]).includes(v)) out.add(v as DesignRole);
    else {
      const hit = LEGACY[v.toLocaleLowerCase("tr")];
      if (hit) out.add(hit);
    }
  }
  return PLACE_ORDER.filter((r) => out.has(r));
}

/** Mockup yonu / konumu (tek secim): on, arka, yanlar ve yakin cekimler. */
export const ANGLES = ["front", "back", "right", "left", "close_print", "close_pocket", "close_neck", "close_sleeve", "close_fabric"] as const;
export type Angle = (typeof ANGLES)[number];
export const asAngle = (v: unknown): string => ((ANGLES as readonly unknown[]).includes(v) ? (v as string) : "");

/** Kayitli deger -> ceviri anahtari (rol, cinsiyet, yon); taninmayan deger oldugu gibi gosterilir. */
export function valueLabelKey(v: string): string | null {
  if ((DESIGN_ROLES as readonly string[]).includes(v)) return `ctlg.place.${v}`;
  if (v === "Male" || v === "Female") return `ctlg.gender.${v}`;
  return null;
}
