// Etsy form-urlencoded kodlayicisi (TEK kodlayici; createDraftListing, updateListing, createShopSection,
// updateListingProperty bunu kullanir). Saf ve testlidir; "server-only" icermez.
//
// Dizi kodlamasi: TEK alan, virgulle ayrilmis deger (tags=a,b,c ; image_ids=1,2,3 ; value_ids=1,2).
// Kaynak: Etsy "Listings Tutorial" (developers.etsy.com/documentation/tutorials/listings): createDraftListing
// ornegi `urlencoded.append("image_ids", "378848,238298,030076")`; OpenAPI semasi tags icin "A comma-separated
// list of tag strings" der. Tekrarlanan alan (tags=a&tags=b) ya da tags[] KULLANILMAZ.
// TODO(verify): test taslagi bu kodlamayi (ozellikle tags/materials/production_partner_ids) dogrulayacak.
// Boolean: "true" / "false". Bos dizi ve null/undefined GONDERILMEZ (alan atlanir).

export type FormValue = string | number | boolean | readonly (string | number)[] | null | undefined;

export class EncodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EncodeError";
  }
}

function encodeScalar(key: string, v: string | number | boolean): string {
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw new EncodeError(`"${key}" is not a valid number.`);
    return String(v);
  }
  return v;
}

/** Alan -> kodlanmis metin sozlugu (sirayi korur). Plan ekraninda da aynen gosterilir. */
export function encodeFormFields(input: Record<string, FormValue>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      const parts = (value as readonly (string | number)[]).map((el) => encodeScalar(key, el));
      const bad = parts.find((p) => p.includes(","));
      if (bad !== undefined) {
        throw new EncodeError(`"${key}" cannot contain commas because Etsy uses them as separators: "${bad}"`);
      }
      out[key] = parts.join(",");
    } else {
      out[key] = encodeScalar(key, value as string | number | boolean);
    }
  }
  return out;
}

export function toUrlSearchParams(fields: Record<string, string>): URLSearchParams {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) p.append(k, v);
  return p;
}
