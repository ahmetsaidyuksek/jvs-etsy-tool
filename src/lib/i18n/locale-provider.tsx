import { getT } from "./server";
import { I18nProvider } from "./client";

/** Sunucu: cerezden dili okuyup sozlugu istemci bilesenlerine saglar. Suspense icinde kullanilmali. */
export async function LocaleProvider({ children }: { children: React.ReactNode }) {
  const { locale, dict } = await getT();
  return (
    <I18nProvider locale={locale} dict={locale === "tr" ? undefined : dict}>
      {children}
    </I18nProvider>
  );
}
