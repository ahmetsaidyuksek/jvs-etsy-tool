import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ShieldCheck, Monitor, Smartphone, Tablet, HelpCircle, MapPin } from "lucide-react";
import { EndSession } from "./end-session";
import { requireAccountSession } from "@/lib/auth";
import { personalSessions } from "@/lib/auth/session-list";
import { getT } from "@/lib/i18n/server";
import { accountSessionsText } from "@/lib/i18n/dictionaries/account-sessions";
import { Skeleton } from "@/components/ui/skeleton";

async function SessionList() {
  const session = await requireAccountSession();
  const [{locale,t}, rows] = await Promise.all([getT(), personalSessions(session)]);
  const d = accountSessionsText[locale];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  const stamp = (value: Date | null) => value
    ? <time dateTime={value.toISOString()}>{date.format(value)}</time>
    : d.unknown;
  const countries = new Intl.DisplayNames([locale], { type:"region" });
  return <div className="mx-auto max-w-4xl space-y-5">
    <Link href="/account" prefetch={false} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden />{d.back}
    </Link>
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{d.heading}
          <span className="ml-2 rounded-full bg-muted px-2.5 py-1 align-middle text-sm">{rows.length}</span>
        </h1>
        <p className="text-sm text-muted-foreground">{d.info}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {rows.length>1&&<EndSession locale={locale} target="others" label={d.others}/>}
        <EndSession locale={locale} target="all" label={t("authAccount.logoutAll")}/>
      </div>
    </header>
    {!rows.length && <p role="status">{d.unavailable}</p>}
    <ul className="space-y-4">
      {rows.map(row=>{
        const Icon=row.device==="computer"?Monitor:row.device==="tablet"?Tablet:row.device==="phone"?Smartphone:HelpCircle;
        const device=row.device==="computer"||row.device==="phone"||row.device==="tablet"?d[row.device]:d.unknown;
        const country=row.country?countries.of(row.country):null;
        const location=[row.city,country].filter(Boolean).join(", ")||d.unknown;
        const title=[device,row.os,row.browser].filter(Boolean).join(" · ");
        return <li key={row.ref} className={"rounded-xl border bg-card shadow-xs "+(row.current?"border-primary/40":"")}>
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="rounded-xl bg-muted p-3"><Icon aria-hidden className="size-5"/></span>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold">{device}</h2>
                  {row.current&&<span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    <ShieldCheck className="size-3.5" aria-hidden/>{d.current}</span>}
                </div>
                <p className="flex items-center gap-1 text-sm text-muted-foreground" title={d.location}>
                  <MapPin aria-hidden className="size-3.5 shrink-0"/><span className="break-words">{location}</span>
                </p>
              </div>
            </div>
            {row.ref&&<EndSession locale={locale} target={row.ref} current={row.current} label={d.end}
              description={[title,location,date.format(row.createdAt)+" UTC"].join(" · ")}/>}
          </div>
          <dl className="grid grid-cols-1 gap-x-4 gap-y-4 border-t p-5 text-sm sm:grid-cols-2 lg:grid-cols-4 [&_dt]:mb-1 [&_dt]:text-xs [&_dt]:text-muted-foreground">
            <div><dt>{d.os}</dt><dd>{row.os??d.unknown}</dd></div>
            <div><dt>{d.browser}</dt><dd>{row.browser??d.unknown}</dd></div>
            <div className="lg:col-span-2"><dt>{d.ip}</dt><dd className="break-all font-mono">{row.ip??d.unknown}</dd></div>
            <div><dt>{d.last}</dt><dd>{stamp(row.lastActiveAt)}</dd></div>
            <div><dt>{d.created}</dt><dd>{stamp(row.createdAt)}</dd></div>
            <div><dt>{d.expires}</dt><dd>{stamp(row.expiresAt)}</dd></div>
            <div><dt>{d.method}</dt><dd>{d[row.method]}{row.mfa&&<span className="ml-2 text-xs text-muted-foreground" title={d.mfa}>2FA ✓</span>}</dd></div>
          </dl>
        </li>;
      })}
    </ul>
    <p className="text-xs leading-relaxed text-muted-foreground">{d.hint}</p>
  </div>;
}

export default function SessionsPage() {
  return <Suspense fallback={<Skeleton className="mx-auto h-64 w-full max-w-4xl" />}><SessionList /></Suspense>;
}
