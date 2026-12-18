// Silme onayi kurallari (SAF). Buyuk silmeler (herhangi bir bolum silme ya da 10+ oge) onay metni ister.

export const BIG_DELETE_ITEM_THRESHOLD = 10;
export const CONFIRM_WORD = "SIL";

export type ConfirmRequirement = { required: boolean; phrase: string | null; reason: string | null };

export function confirmationRequirement(input: {
  kind: string;
  itemCount: number;
  /** Tek bolum siliniyorsa adi (yazilacak metin) */
  sectionName?: string | null;
}): ConfirmRequirement {
  if (input.kind === "section") {
    if (input.itemCount === 1 && input.sectionName) {
      return { required: true, phrase: input.sectionName, reason: "Deleting a section affects multiple records" };
    }
    return { required: true, phrase: CONFIRM_WORD, reason: "Deleting a section affects multiple records" };
  }
  if (input.itemCount >= BIG_DELETE_ITEM_THRESHOLD) {
    return { required: true, phrase: CONFIRM_WORD, reason: `Deleting ${input.itemCount} items` };
  }
  return { required: false, phrase: null, reason: null };
}

function norm(s: string): string {
  return s.trim().replace(/İ/g, "I").replace(/ı/g, "i").toLocaleUpperCase("en-US");
}

export function isConfirmed(req: ConfirmRequirement, typed: string): boolean {
  if (!req.required || !req.phrase) return true;
  return norm(typed) === norm(req.phrase);
}
