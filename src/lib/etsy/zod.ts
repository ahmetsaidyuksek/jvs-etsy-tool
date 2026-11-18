// limits.ts dogrulayicilarini zod superRefine ile kullanmak icin kucuk yardimci (saf, istemci-guvenli).
import type { z } from "zod";

/** Dogrulayici hata metni doner (gecerliyse null); zod sorununa cevrilir. */
export function refineWith<T>(fn: (value: T) => string | null) {
  return (value: T, ctx: z.RefinementCtx): void => {
    const message = fn(value);
    if (message) ctx.addIssue({ code: "custom", message });
  };
}
