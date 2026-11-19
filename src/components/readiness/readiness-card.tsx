import Link from "next/link";
import { CheckCircle2, CircleAlert, TriangleAlert } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ReadinessResult } from "@/lib/readiness/check";
import { cn } from "@/lib/utils";

/** Ilan detay sayfasi: "Yayına hazırlık" karti (kayitli hal uzerinden). */
export function ListingReadinessCard({ result }: { result: ReadinessResult }) {
  if (!result.applicable) return null;
  const errors = result.items.filter((i) => i.level === "error");
  const warns = result.items.filter((i) => i.level === "warn");
  return (
    <Card data-testid="listing-readiness">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Yayına hazırlık
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-xs font-medium",
              errors.length > 0
                ? "bg-destructive/10 text-destructive"
                : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
            )}
          >
            {errors.length > 0 ? `${errors.length} sorun` : "Hazır"}
          </span>
          {warns.length > 0 && (
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
              {warns.length} uyarı
            </span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {result.items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
            Tüm kontroller geçti; ilan Etsy&apos;ye gönderilmeye hazır.
          </p>
        ) : (
          <>
            {errors.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Hataları gidermeden Etsy&apos;ye gönderilemez. Bu kontrol kayıtlı hâli gösterir; düzenledikten sonra Kaydet&apos;e basın.
              </p>
            )}
            <ul className="space-y-1.5" data-testid="listing-readiness-list">
              {[...errors, ...warns].map((i, idx) => {
                const Icon = i.level === "error" ? CircleAlert : TriangleAlert;
                return (
                  <li key={`${i.id}-${idx}`} className="flex items-start gap-2 text-sm" data-level={i.level}>
                    <Icon className={cn("mt-0.5 size-4 shrink-0", i.level === "error" ? "text-destructive" : "text-amber-600 dark:text-amber-400")} />
                    <span className="min-w-0 flex-1">
                      <span className={cn(i.level === "error" && "font-medium")}>{i.message}</span>
                      {i.fix && (
                        <Link href={i.fix.href} className="ml-2 text-primary hover:underline">
                          {i.fix.label}
                        </Link>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
            {errors.length === 0 && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
                Engelleyen hata yok; uyarılar isteğe bağlıdır.
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
