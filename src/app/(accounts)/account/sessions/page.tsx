import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { requireAccountSession } from "@/lib/auth";
import { personalSessions } from "@/lib/auth/session-list";
import { getLocale } from "@/lib/i18n/server";
import { accountSessionsText } from "@/lib/i18n/dictionaries/account-sessions";
import { Skeleton } from "@/components/ui/skeleton";

async function SessionList() {
  const session = await requireAccountSession();
  const [locale, rows] = await Promise.all([getLocale(), personalSessions(session)]);
  const d = accountSessionsText[locale];
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  const stamp = (value: Date | null) => value
    ? <time dateTime={value.toISOString()}>{date.format(value)}</time>
    : d.unknown;
  return <main className="mx-auto max-w-4xl space-y-5">
    <Link href="/account" prefetch={false} className="inline-flex items-center gap-2 text-sm hover:underline">
      <ArrowLeft className="size-4" aria-hidden />{d.back}
    </Link>
    <header>
      <h1 className="text-2xl font-semibold tracking-tight">{d.heading}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{d.info}</p>
    </header>
    {!rows.length && <p role="status">{d.unavailable}</p>}
    <ul className="space-y-3">
      {rows.map((row, index) => <li key={index} className="space-y-4 rounded-xl border bg-card p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          {row.current && <ShieldCheck aria-hidden className="size-5 text-primary" />}
          {row.current ? d.current : d.other}
        </h2>
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3 [&_dt]:mb-1 [&_dt]:text-muted-foreground">
          <div><dt>{d.method}</dt><dd>{d[row.method]}</dd></div>
          <div><dt>{d.mfa}</dt><dd>{row.mfa ? d.verified : d.unknown}</dd></div>
          <div><dt>{d.last}</dt><dd>{stamp(row.lastActiveAt)}</dd></div>
          <div><dt>{d.created}</dt><dd>{stamp(row.createdAt)}</dd></div>
          <div><dt>{d.expires}</dt><dd>{stamp(row.expiresAt)}</dd></div>
        </dl>
      </li>)}
    </ul>
  </main>;
}

export default function SessionsPage() {
  return <Suspense fallback={<Skeleton className="mx-auto h-64 w-full max-w-4xl" />}><SessionList /></Suspense>;
}
