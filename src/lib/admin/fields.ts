// Admin paneli saf yardimcilari: alan -> girdi tipi, deger donusumu/dogrulama, maskeleme, gosterim.
// Sunucu/istemci bagimliligi yok (node:test ile test edilir).

export type FieldMeta = {
  name: string;
  /** Prisma skaler tipi: String | Int | Float | Boolean | DateTime | Json | Bytes | BigInt | Decimal */
  type: string;
  isRequired: boolean;
  isId: boolean;
  isUpdatedAt: boolean;
};

export type InputKind =
  | "text"
  | "number"
  | "checkbox"
  | "datetime"
  | "json"
  | "readonly";

export function inputKindFor(field: FieldMeta): InputKind {
  if (field.isId || field.isUpdatedAt) return "readonly";
  switch (field.type) {
    case "String":
      return "text";
    case "Int":
    case "Float":
      return "number";
    case "Boolean":
      return "checkbox";
    case "DateTime":
      return "datetime";
    case "Json":
      return "json";
    default:
      // Bytes, BigInt, Decimal: genel duzenleyicide desteklenmez
      return "readonly";
  }
}

export function isEditable(field: FieldMeta): boolean {
  return inputKindFor(field) !== "readonly";
}

export type CoerceResult =
  | { ok: true; value: unknown }
  | { ok: false; error: string };

/** Form degerini (metin) Prisma'nin bekledigi tipe cevirir. isNull: "NULL" anahtari secili. */
export function coerceValue(
  field: FieldMeta,
  raw: string | null,
  isNull: boolean,
): CoerceResult {
  const label = field.name;
  if (isNull) {
    if (field.isRequired) {
      return { ok: false, error: `${label}: zorunlu alan NULL olamaz.` };
    }
    return { ok: true, value: null };
  }
  const text = raw ?? "";
  switch (inputKindFor(field)) {
    case "text":
      return { ok: true, value: text };
    case "checkbox":
      if (text === "true") return { ok: true, value: true };
      if (text === "false") return { ok: true, value: false };
      return { ok: false, error: `${label}: geçersiz mantıksal değer.` };
    case "number": {
      const t = text.trim();
      if (t === "") {
        return field.isRequired
          ? { ok: false, error: `${label}: sayı boş olamaz.` }
          : { ok: true, value: null };
      }
      if (field.type === "Int") {
        if (!/^-?\d+$/.test(t) || !Number.isSafeInteger(Number(t))) {
          return { ok: false, error: `${label}: geçerli bir tam sayı girin.` };
        }
        return { ok: true, value: Number(t) };
      }
      const n = Number(t);
      if (!Number.isFinite(n)) {
        return { ok: false, error: `${label}: geçerli bir sayı girin.` };
      }
      return { ok: true, value: n };
    }
    case "datetime": {
      const t = text.trim();
      if (t === "") {
        return field.isRequired
          ? { ok: false, error: `${label}: tarih boş olamaz.` }
          : { ok: true, value: null };
      }
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(t);
      if (!m) return { ok: false, error: `${label}: geçersiz tarih/saat.` };
      const d = new Date(`${m[1]}T${m[2]}:${m[3] ?? "00"}Z`); // UTC
      if (Number.isNaN(d.getTime())) {
        return { ok: false, error: `${label}: geçersiz tarih/saat.` };
      }
      return { ok: true, value: d };
    }
    case "json": {
      try {
        return { ok: true, value: JSON.parse(text) };
      } catch {
        return { ok: false, error: `${label}: geçerli bir JSON değil.` };
      }
    }
    default:
      return { ok: false, error: `${label}: bu alan düzenlenemez.` };
  }
}

/** Date -> "YYYY-MM-DDTHH:mm:ss" (UTC), datetime-local girdisi icin. */
export function toDatetimeLocal(value: Date | string | null): string {
  if (value === null) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 19);
}

const SENSITIVE_NAME =
  /token|secret|password|passwd|api[-_]?key|authorization|credential/i;

/**
 * Gizli gorunumlu alan mi? Ad desenine uyan sutunlar; ayrica key/value tablolarinda
 * (Setting) key'i desene uyan satirin "value" sutunu.
 */
export function isSensitiveField(
  fieldName: string,
  row?: Record<string, unknown> | null,
): boolean {
  if (SENSITIVE_NAME.test(fieldName)) return true;
  if (
    fieldName === "value" &&
    row &&
    typeof row.key === "string" &&
    SENSITIVE_NAME.test(row.key)
  ) {
    return true;
  }
  return false;
}

export const MASK = "••••••••";

/** Tablo hucresi icin metin; null ayri gosterilir. */
export function displayValue(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Uint8Array) return `<${value.byteLength} bayt>`;
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function truncate(
  text: string,
  max = 80,
): { text: string; cut: boolean } {
  if (text.length <= max) return { text, cut: false };
  return { text: text.slice(0, max) + "…", cut: true };
}

/** Prisma hatasini okunur Turkce mesaja cevirir (ham sorgu/deger sizdirmaz). */
export function describePrismaError(err: unknown): string {
  const e = err as { code?: unknown; message?: unknown };
  const code = typeof e?.code === "string" ? e.code : "";
  switch (code) {
    case "P2003":
      return "Bu kayıt başka kayıtlarla ilişkili olduğu için işlem yapılamadı (yabancı anahtar kısıtı). Önce bağlı kayıtları silin veya değiştirin.";
    case "P2002":
      return "Benzersizlik kısıtı ihlal edildi: aynı değere sahip başka bir kayıt var.";
    case "P2025":
      return "Kayıt bulunamadı (başka biri silmiş olabilir).";
    case "P2000":
      return "Girilen değer sütun için çok uzun.";
    case "P2011":
      return "Zorunlu bir alan NULL bırakılamaz.";
    case "P2014":
      return "İşlem, kayıtlar arasındaki zorunlu bir ilişkiyi bozacağı için yapılamadı.";
  }
  const msg = typeof e?.message === "string" ? e.message : "Bilinmeyen hata";
  if (/FOREIGN KEY constraint/i.test(msg)) {
    return "Bu kayıt başka kayıtlarla ilişkili olduğu için işlem yapılamadı (yabancı anahtar kısıtı).";
  }
  if (/UNIQUE constraint/i.test(msg)) {
    return "Benzersizlik kısıtı ihlal edildi: aynı değere sahip başka bir kayıt var.";
  }
  if (/NOT NULL constraint/i.test(msg)) {
    return "Zorunlu bir alan NULL bırakılamaz.";
  }
  const last = msg.trim().split("\n").pop() ?? msg;
  return `Veritabanı hatası${code ? ` (${code})` : ""}: ${last.slice(0, 300)}`;
}

/** Duzenleme formundaki ilk deger (metin) ve NULL durumu; sunucu degismeyen alanlari atlamak icin de kullanir. */
export function initialFormValue(
  field: FieldMeta,
  value: unknown,
): { isNull: boolean; text: string } {
  if (value === null || value === undefined) return { isNull: true, text: "" };
  switch (inputKindFor(field)) {
    case "datetime":
      return {
        isNull: false,
        text: toDatetimeLocal(value as Date | string),
      };
    case "json":
      return { isNull: false, text: JSON.stringify(value, null, 2) };
    case "checkbox":
      return { isNull: false, text: value ? "true" : "false" };
    default:
      return { isNull: false, text: displayValue(value) ?? "" };
  }
}
