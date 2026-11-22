// Tasarim dosyasi rolleri = baski yerlesimleri (tek kaynak). Saf modul; istemci ve sunucuda kullanilir.
// "sleeve" kimligi GERIYE DONUK uyumluluk icin Sag Kol Disi'dir (eski kutular ve dosyalar bunu kullanir).

export const DESIGN_ROLES = [
  "front",
  "back",
  "sleeve_right_inner",
  "sleeve_left_inner",
  "sleeve",
  "sleeve_left_outer",
  "collar",
  "pocket",
  "shoulder_right",
  "shoulder_left",
] as const;
export type DesignRole = (typeof DESIGN_ROLES)[number];
/** On disindaki (istege bagli) roller. */
export type ExtraRole = Exclude<DesignRole, "front">;
export const EXTRA_ROLES: readonly ExtraRole[] = DESIGN_ROLES.filter((r): r is ExtraRole => r !== "front");

export const DESIGN_ROLE_LABELS: Record<DesignRole, string> = {
  front: "Ön Yüz",
  back: "Arka Yüz",
  sleeve_right_inner: "Sağ Kol İçi",
  sleeve_left_inner: "Sol Kol İçi",
  sleeve: "Sağ Kol Dışı",
  sleeve_left_outer: "Sol Kol Dışı",
  collar: "Yaka",
  pocket: "Cep",
  shoulder_right: "Sağ Omuz",
  shoulder_left: "Sol Omuz",
};

/** Drive dosya adi eki (ASCII, benzersiz). Ön eksiz; "kol" eski kol dosyalari icin korunur (= Sag Kol Disi). */
export const DESIGN_ROLE_SUFFIX: Record<DesignRole, string> = {
  front: "",
  back: "arka",
  sleeve_right_inner: "sag kol ic",
  sleeve_left_inner: "sol kol ic",
  sleeve: "kol",
  sleeve_left_outer: "sol kol",
  collar: "yaka",
  pocket: "cep",
  shoulder_right: "sag omuz",
  shoulder_left: "sol omuz",
};

export const isDesignRole = (v: unknown): v is DesignRole => typeof v === "string" && (DESIGN_ROLES as readonly string[]).includes(v);

/** En fazla bir dosya/rol ve en fazla on rol. */
export const MAX_FILES_PER_DESIGN = DESIGN_ROLES.length;
