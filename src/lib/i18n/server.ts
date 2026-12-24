import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, normalizeLocale, type Locale } from "./config";
import { DICTIONARIES } from "./dictionaries";
import { createT } from "./translate";

export async function getLocale(): Promise<Locale> {
  try {
    return normalizeLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  } catch (error) {
    // Background jobs and unit tests have no request scope. Do not swallow Next.js runtime/prerender errors.
    if (error instanceof Error && /outside a request scope/i.test(error.message)) return DEFAULT_LOCALE;
    throw error;
  }
}

export async function getT() {
  const locale = await getLocale();
  const dict = DICTIONARIES[locale];
  return { t: createT(dict), locale, dict };
}
