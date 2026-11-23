import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getT } from "@/lib/i18n/server";

/** Senkron butonlari artik "Saglik ve senkron" sayfasinda; Ayarlar yalnizca oraya baglanir. */
export async function SyncLinkCard() {
  const { t } = await getT();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settingsSync.title")}</CardTitle>
        <CardDescription>{t("settingsSync.description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Link href="/sistem/saglik" className={buttonVariants()}>
          {t("settingsSync.open")}
        </Link>
      </CardContent>
    </Card>
  );
}
