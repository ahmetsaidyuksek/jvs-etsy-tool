// Saf yardimcilar (server-only degil): klasor baglantisi ayristirma ve alt klasor kurallari.
import type { InkTone } from "@/lib/profiles/types";

const ID_RE = /^[A-Za-z0-9_-]{10,}$/;

/** Ham klasor kimligini veya Drive baglantisini klasor kimligine cevirir; gecersizse null. */
export function parseFolderId(input: string): string | null {
  const text = (input ?? "").trim();
  if (!text) return null;
  if (ID_RE.test(text)) return text;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.hostname !== "drive.google.com" && url.hostname !== "docs.google.com") return null;
  const m = url.pathname.match(/\/folders\/([A-Za-z0-9_-]+)/);
  if (m && ID_RE.test(m[1])) return m[1];
  const id = url.searchParams.get("id");
  if (id && ID_RE.test(id)) return id;
  return null;
}

const LIGHT_FOLDERS = new Set(["light", "light", "acik", "white ink"]);
const DARK_FOLDERS = new Set(["dark", "koyu", "black ink"]);

/** Alt klasor adindan murekkep tonu; ilgisiz klasor icin null. */
export function inkToneFromFolderName(name: string): "light" | "dark" | null {
  const n = name.trim().toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
  const ascii = n.replace(/ı/g, "i");
  if (LIGHT_FOLDERS.has(n) || LIGHT_FOLDERS.has(ascii)) return "light";
  if (DARK_FOLDERS.has(n) || DARK_FOLDERS.has(ascii)) return "dark";
  return null;
}

/** Dosya adindaki "light"/"white" veya "dark"/"black" ipucu. */
export function inkToneFromFileName(fileName: string): InkTone {
  const tokens = fileName
    .replace(/\.[a-z0-9]{2,5}$/i, "")
    .toLowerCase()
    .split(/[^a-z0-9çğıöşü]+/)
    .filter(Boolean);
  const light = tokens.some((t) => t === "light" || t === "white");
  const dark = tokens.some((t) => t === "dark" || t === "black");
  if (light && !dark) return "light";
  if (dark && !light) return "dark";
  return "any";
}
