import { connection } from "next/server";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PerformanceTable } from "@/components/performance/performance-table";
import { requireSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { loadPerformanceRows } from "@/lib/performance/queries";
import { PERF_FLAGS, type PerfFlag } from "@/lib/performance/stats";
import { SEO_LOW_SCORE } from "@/lib/seo/score";
import { listProfiles } from "@/lib/repositories/profiles";
import { listSections } from "@/lib/repositories/sections";

type SearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const fieldClass = "h-8 rounded-md border bg-background px-2 text-sm text-foreground";

async function PerformanceContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await connection();
  await requireSession();
  const sp = await searchParams;
  const section = first(sp.section) || undefined;
  const profile = first(sp.profile) || undefined;
  const originRaw = first(sp.origin);
  const origin = originRaw === "app" || originRaw === "imported" ? originRaw : undefined;
  const flagRaw = first(sp.flag);
  const flag = (PERF_FLAGS as readonly string[]).includes(flagRaw ?? "") ? (flagRaw as PerfFlag) : undefined;
  const seoLow = first(sp.seo) === "low";

  const [{ t }, sections, profiles, all] = await Promise.all([getT(), listSections(), listProfiles(), loadPerformanceRows({ section, profile, origin })]);
  const rows = all.filter((r) => (!flag || r.flags.includes(flag)) && (!seoLow || r.seoScore < SEO_LOW_SCORE));
  const filtered = Boolean(section || profile || origin || flag || seoLow);
  const partial = rows.find((r) => r.views30 !== null && r.partial);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("perf.title")}</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">{t("perf.subtitle")}</p>
      </div>

      <form action="/satislar/performans" className="flex flex-wrap items-end gap-3 text-sm" data-testid="performance-filters">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("perf.filters.section")}
          <select name="section" defaultValue={section ?? ""} className={fieldClass}>
            <option value="">{t("perf.filters.all")}</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("perf.filters.profile")}
          <select name="profile" defaultValue={profile ?? ""} className={fieldClass}>
            <option value="">{t("perf.filters.all")}</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("perf.filters.origin")}
          <select name="origin" defaultValue={origin ?? ""} className={fieldClass}>
            <option value="">{t("perf.filters.all")}</option>
            <option value="app">{t("perf.filters.app")}</option>
            <option value="imported">{t("perf.filters.imported")}</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          {t("perf.filters.flag")}
          <select name="flag" defaultValue={flag ?? ""} className={fieldClass}>
            <option value="">{t("perf.filters.all")}</option>
            {PERF_FLAGS.map((f) => (
              <option key={f} value={f}>
                {t(`perf.flags.${f}`)}
              </option>
            ))}
          </select>
        </label>
        {seoLow && <input type="hidden" name="seo" value="low" />}
        <button type="submit" className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t("perf.filters.apply")}
        </button>
        <a href="/satislar/performans" className={buttonVariants({ variant: "ghost", size: "sm" })}>
          {t("perf.filters.clear")}
        </a>
      </form>

      <p className="text-xs text-muted-foreground">
        {t("perf.summary", { count: rows.length })} · {t("perf.note")}
        {partial ? ` * ${t("perf.partial", { days: partial.spanDays })}` : ""}
      </p>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">{filtered ? t("perf.emptyFiltered") : t("perf.empty")}</div>
      ) : (
        <PerformanceTable rows={rows} />
      )}
    </div>
  );
}

export default function PerformancePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <div className="mx-auto w-full max-w-[1800px]">
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <PerformanceContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
