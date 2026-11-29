import { Suspense } from "react";
import { connection } from "next/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { configuredBgProviders } from "@/lib/studio/bg-providers";
import { isGeminiConfigured } from "@/lib/studio/gemini";
import { CLEANUP_TOOLS, IMAGE_MODELS, IMAGE_SIZES, PRICES_CHECKED_AT, TEXT_MODELS } from "@/lib/studio/pricing";
import { spentUsd } from "@/lib/studio/service";

const usd = (v: number | undefined) => (v === undefined ? "—" : `$${v < 0.1 ? v.toFixed(4) : v.toFixed(3)}`);

/** API fiyat tablosu: Gemini gorsel ve metin modelleri, arka plan / leke temizleme servisleri, 100 tasarim icin ornek maliyet. */
async function Content() {
  await connection();
  await requireSession();
  const [{ t }, spent30] = await Promise.all([getT(), spentUsd(30)]);
  const providers = configuredBgProviders();
  const nb = IMAGE_MODELS[0];
  // Ornek: 100 tasarim x 2 varyant (acik + koyu), 2K
  const example = 100 * 2 * (nb.price["2K"] ?? 0);
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.pricing")}</h1>
        <p className="max-w-3xl text-muted-foreground">{t("studio.price.subtitle", { date: PRICES_CHECKED_AT })}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>{t("studio.price.status")}</CardDescription>
            <CardTitle className="text-base">{isGeminiConfigured() ? t("studio.price.geminiOn") : t("studio.price.geminiOff")}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{t("studio.price.spent")}</CardDescription>
            <CardTitle className="text-base">
              ${spent30.total.toFixed(2)} · {t("studio.price.images", { count: spent30.images })}
            </CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <CardDescription>{t("studio.price.example")}</CardDescription>
            <CardTitle className="text-base">${example.toFixed(2)}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("studio.price.imageTitle")}</CardTitle>
          <CardDescription>{t("studio.price.imageHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("studio.price.model")}</TableHead>
                {IMAGE_SIZES.map((s) => (
                  <TableHead key={s} className="text-right">
                    {s}
                  </TableHead>
                ))}
                <TableHead className="text-right">{t("studio.price.batch")}</TableHead>
                <TableHead>{t("studio.price.note")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {IMAGE_MODELS.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>
                    <span className="font-medium">{m.nickname}</span>
                    <span className="block font-mono text-xs text-muted-foreground">{m.id}</span>
                  </TableCell>
                  {IMAGE_SIZES.map((s) => (
                    <TableCell key={s} className="text-right tabular-nums">
                      {usd(m.price[s])}
                    </TableCell>
                  ))}
                  <TableCell className="text-right tabular-nums">{m.batch ? Object.entries(m.batch).map(([k, v]) => `${k} ${usd(v)}`).join(" · ") : "—"}</TableCell>
                  <TableCell className="text-xs">
                    {m.deprecated && <Badge variant="outline" className="mr-1">{t("studio.price.until", { date: m.deprecated })}</Badge>}
                    {m.note}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-2 text-xs text-muted-foreground">
            {t("studio.price.source")}{" "}
            <a className="underline" href="https://aistudio.google.com/docs/pricing" target="_blank" rel="noreferrer">
              aistudio.google.com/docs/pricing
            </a>
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("studio.price.textTitle")}</CardTitle>
          <CardDescription>{t("studio.price.textHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("studio.price.model")}</TableHead>
                <TableHead className="text-right">{t("studio.price.input")}</TableHead>
                <TableHead className="text-right">{t("studio.price.output")}</TableHead>
                <TableHead>{t("studio.price.freeTier")}</TableHead>
                <TableHead>{t("studio.price.note")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {TEXT_MODELS.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-mono text-sm">{m.id}</TableCell>
                  <TableCell className="text-right tabular-nums">${m.inPerM.toFixed(2)}</TableCell>
                  <TableCell className="text-right tabular-nums">${m.outPerM.toFixed(2)}</TableCell>
                  <TableCell>{m.freeTier ? t("studio.price.yes") : t("studio.price.no")}</TableCell>
                  <TableCell className="text-xs">{m.note}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("studio.price.cleanTitle")}</CardTitle>
          <CardDescription>{t("studio.price.cleanHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("studio.price.service")}</TableHead>
                <TableHead>{t("studio.price.what")}</TableHead>
                <TableHead>{t("studio.price.price")}</TableHead>
                <TableHead>{t("studio.price.freeTier")}</TableHead>
                <TableHead>{t("studio.price.inApp")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CLEANUP_TOOLS.map((x) => {
                const on = x.integrated === "yes" || (x.integrated === "env" && providers.some((p) => (p === "removebg" ? x.name.startsWith("remove.bg") : x.name.startsWith("Photoroom"))));
                return (
                  <TableRow key={x.name}>
                    <TableCell className="font-medium">
                      {x.source ? (
                        <a href={x.source} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                          {x.name}
                        </a>
                      ) : (
                        x.name
                      )}
                    </TableCell>
                    <TableCell className="text-xs">{x.what}</TableCell>
                    <TableCell className="text-xs">{x.price}</TableCell>
                    <TableCell className="text-xs">{x.free}</TableCell>
                    <TableCell className="text-xs">
                      {x.integrated === "no" ? (
                        <span className="text-muted-foreground">{t("studio.price.notIntegrated")}</span>
                      ) : on ? (
                        <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">{t("studio.price.active")}</Badge>
                      ) : (
                        <Badge variant="outline">{t("studio.price.needsKey")}</Badge>
                      )}
                      {x.note && <span className="mt-1 block text-muted-foreground">{x.note}</span>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <p className="mt-2 text-xs text-muted-foreground">{t("studio.price.disclaimer")}</p>
        </CardContent>
      </Card>
    </>
  );
}

export default function PricingPage() {
  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content />
      </Suspense>
    </div>
  );
}
