"use client";

import { useEffect, useRef, useState } from "react";
import { Check, LogOut, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import type { BrowserAccounts } from "@/lib/auth/browser-accounts";
import { accountLabel, initials } from "@/lib/auth/profile";
import { useLocale } from "@/lib/i18n/client";
import { browserLabels } from "@/lib/i18n/dictionaries/browser-accounts";
import { Button, buttonVariants } from "./ui/button";

type Choice = NonNullable<BrowserAccounts["current"]>;
type Command = "switch" | "logout" | "remove" | "all";
let navigating = false;

// Cookie changes are also visible after a tab wakes up or returns from bfcache.
// The marker holds no authentication data. Scope checks on the server are final.
export function AccountSync({ marker }: { marker: string }) {
  useEffect(() => {
    function check() {
      const actual = document.cookie.split("; ").find(c => c.startsWith("jvs_account_change="))?.split("=")[1] ?? "";
      if (!navigating && marker !== actual) {
        navigating = true;
        location.replace("/");
      }
    }
    function wake() {
      navigating = false;
      check();
    }
    const events = window.cookieStore;
    events?.addEventListener("change", check);
    window.addEventListener("pageshow", wake);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    const timer = events ? undefined : window.setInterval(check, 2000);
    check();
    return () => {
      events?.removeEventListener("change", check);
      window.removeEventListener("pageshow", wake);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [marker]);
  return null;
}

export function useBrowserAccounts(accounts: BrowserAccounts) {
  const labels = browserLabels[useLocale()];
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  async function run(command: Command, ref = "", invitation = false) {
    if (busy.current || navigating) return;
    if (command === "all" && !window.confirm(labels.confirm)) return;
    if (command === "remove" && !window.confirm(labels.confirmRemove)) return;
    busy.current = navigating = true;
    setPending(true);
    try {
      const result = await fetch("/api/account/browser", {
        method: "POST", mode: "same-origin", cache: "no-store",
        headers: { "x-jvs-browser": accounts.revision, "x-jvs-command": command, "x-jvs-choice": ref },
      });
      if (result.status === 409) {
        toast.error(labels.changed, { action: { label: labels.refresh, onClick: () => location.reload() } });
      } else if (result.ok) {
        const { destination } = await result.json();
        // Discard prefetched routes and in-memory form state from the previous account.
        location.replace(invitation && command === "switch" ? "/invitation" : destination);
        return;
      } else toast.error(labels.failed);
    } catch { toast.error(labels.failed); }
    busy.current = navigating = false;
    setPending(false);
  }
  return { labels, run, pending };
}

export function AccountIdentity({ account, current = false }: { account: Choice; current?: boolean }) {
  const labels = browserLabels[useLocale()];
  return <>
    <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-sm font-semibold text-primary">{initials(account)}</span>
    <span className="min-w-0 flex-1 text-left">
      <span className="block truncate text-sm font-semibold">{accountLabel(account)}</span>
      <span className="block truncate text-xs text-muted-foreground" title={account.email}>{account.email}</span>
    </span>
    {current && <span className="text-primary" title={labels.current}><Check className="size-4"/><span className="sr-only">{labels.current}</span></span>}
  </>;
}

export function BrowserAccountList({ accounts, compact = false, invitation = false }: {
  accounts: BrowserAccounts; compact?: boolean; invitation?: boolean;
}) {
  const { labels, run, pending } = useBrowserAccounts(accounts);
  if (compact && !accounts.others.length) return null;
  return <section className={compact ? "mb-5 space-y-3 border-b pb-4" : "mx-auto max-w-2xl space-y-5"}>
    {compact ? <h2 className="text-sm font-medium">{labels.saved}</h2> :
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><Users className="size-6"/>{labels.manage}</h1>
        <p className="text-sm text-muted-foreground">{labels.info}</p>
      </header>}
    <div className="divide-y overflow-hidden rounded-xl border bg-card">
      {!compact && accounts.current && <div className="flex flex-wrap items-center gap-3 bg-primary/5 p-4">
        <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-3"><AccountIdentity account={accounts.current} current/></div>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => run("logout")}>{labels.logout}</Button>
      </div>}
      {accounts.others.map(account => <div key={account.ref} className="flex flex-wrap items-center gap-2 p-3">
        <button type="button" className="flex min-w-0 flex-[1_1_12rem] cursor-pointer items-center gap-3 rounded-lg p-1 hover:bg-accent" disabled={pending}
          onClick={() => run("switch", account.ref, invitation)}>
          <AccountIdentity account={account}/>
        </button>
        {!compact && <Button variant="outline" size="sm" disabled={pending} onClick={() => run("switch", account.ref)}>{labels.use}</Button>}
        <Button variant="ghost" size="sm" disabled={pending} onClick={() => run("remove", account.ref)}>{labels.remove}</Button>
      </div>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      {!compact && <a href="/login?add=1" className={buttonVariants({variant:"outline"})}><Plus/>{labels.add}</a>}
      {!!accounts.others.length && <Button variant="ghost" className="text-destructive" disabled={pending} onClick={() => run("all")}><LogOut/>{labels.all}</Button>}
    </div>
    {!compact && <p className="text-xs leading-5 text-muted-foreground">{labels.trusted}</p>}
  </section>;
}
