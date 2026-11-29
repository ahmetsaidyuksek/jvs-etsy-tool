// Takip listesi sabitleri (istemci ve sunucu ortak; SAF).
export const IDEA_STATUSES = ["idea", "designing", "listed", "dropped"] as const;
export type IdeaStatus = (typeof IDEA_STATUSES)[number];
export const isIdeaStatus = (v: unknown): v is IdeaStatus => typeof v === "string" && (IDEA_STATUSES as readonly string[]).includes(v);

/** Takip listesi durum renkleri (takvim noktalari ve rozetler). */
export const IDEA_STATUS_DOT: Record<IdeaStatus, string> = {
  idea: "bg-sky-500",
  designing: "bg-amber-500",
  listed: "bg-emerald-500",
  dropped: "bg-zinc-400",
};

/** Fikirlerden prompt uretiminde bir seferde en fazla kac fikir (her fikir ayri bir Gemini cagrisi; sayfa suresi 120 sn). */
export const MAX_IDEAS_PER_RUN = 12;
