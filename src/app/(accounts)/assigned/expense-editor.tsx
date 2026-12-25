"use client";

import { useActionState } from "react";
import type { ExpenseEntry, ExpenseResult } from "@/lib/team/expenses";

import { assignedExpensesText } from "@/lib/i18n/dictionaries/assigned-expenses";
import type { Locale } from "@/lib/i18n/config";

const fields = ["etsyFees", "production", "shipping", "ads", "other"] as const satisfies readonly (keyof ExpenseEntry["values"])[];
const input = "rounded-md border bg-background px-3 py-2 min-w-0 w-full";
const button = "rounded-md border px-3 py-2 text-sm disabled:opacity-50";

export function ExpenseEditor({ initial, locale, range, action }: {
  range?: { from: string; to: string };
  initial: ExpenseResult;
  locale: Locale;
  action: (previous: ExpenseResult, form: FormData) => Promise<ExpenseResult>;
}) {
  const d = assignedExpensesText[locale];
  const [state, send, pending] = useActionState(action, initial);
  const { status, page, more, items } = state;
  const failed = status === "blocked" || status === "invalid" || status === "conflict";
  const keyInputs = (item: ExpenseEntry) => <>
    <input type="hidden" name="version" value={item.version} />
    <input type="hidden" name="from" value={item.from} />
    <input type="hidden" name="to" value={item.to} />
    <input type="hidden" name="currency" value={item.currency} />
  </>;
  const editor = (item?: ExpenseEntry) => <form action={send} className="flex min-w-0 flex-wrap items-end gap-3 py-3">
    <input type="hidden" name="page" value={item ? page : 0} />
    <input type="hidden" name="operation" value={item ? "edit" : "create"} />
    {item ? keyInputs(item) : <>
      <label className="grid min-w-0 flex-1 gap-1">{d.from}<input className={input} required name="from" type="date" defaultValue={range?.from} /></label>
      <label className="grid min-w-0 flex-1 gap-1">{d.to}<input className={input} required name="to" type="date" defaultValue={range?.to} /></label>
      <label className="grid min-w-0 gap-1">{d.currency}
        <input className={input + " uppercase"} required maxLength={3} name="currency" pattern="[A-Za-z]{3}" placeholder="USD" title={d.currencyHint} />
      </label>
    </>}
    <div className="grid w-full grid-cols-2 gap-2 md:grid-cols-5">
      {fields.map(key => <label key={key} className="grid min-w-0 gap-1">{d[key]}
        <input className={input} type="text" name={key} inputMode="decimal" maxLength={16}
          required defaultValue={item?.values[key] ?? "0"} />
      </label>)}
    </div>
    <button className="rounded-md bg-primary px-4 py-2 text-primary-foreground" type="submit">{d.save}</button>
  </form>;
  return <section id="expenses" className="scroll-mt-20 space-y-3 rounded-xl border bg-card p-5 text-sm shadow-xs">
    <h2 className="text-base font-semibold">{d.title}</h2>
    {status !== "loaded" && <p className={failed ? "text-destructive" : "font-medium"} role="status">{d[status]}</p>}
    {status !== "blocked" && <fieldset disabled={pending} className="min-w-0 space-y-2 disabled:opacity-60">
      <p className="text-muted-foreground">{d.hint}</p>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer font-medium">{d.add}</summary>
        {editor()}
      </details>
      {!items.length && <p className="text-muted-foreground">{d.empty}</p>}
      {items.map(item => <details key={[item.from, item.to, item.currency, item.version].join("/")} className="rounded-lg border p-3">
        <summary className="cursor-pointer tabular-nums">{item.from} — {item.to} · {item.currency} · {new Intl.NumberFormat(locale, { style: "currency", currency: item.currency }).format(item.total / item.scale)}</summary>
        {editor(item)}
        <details className="border-t pt-3">
          <summary className="cursor-pointer text-destructive">{d.remove}</summary>
          <form action={send} className="mt-2 flex flex-wrap items-center gap-3">
            {keyInputs(item)}
            <input type="hidden" name="page" value={page} />
            <input type="hidden" name="operation" value="delete" />
            <label className="flex items-center gap-2"><input type="checkbox" required name="confirm" value="yes" />{d.confirm}</label>
            <button type="submit" className="rounded-md bg-destructive px-3 py-2 text-white">{d.remove}</button>
          </form>
        </details>
      </details>)}
      {(page > 0 || more) && <form action={send} className="flex flex-wrap items-center justify-end gap-3">
        <input type="hidden" name="operation" value="page" />
        <button className={button} type="submit" name="page" value={page - 1} disabled={page === 0}>{d.later}</button>
        <button className={button} type="submit" name="page" value={page + 1} disabled={!more}>{d.earlier}</button>
      </form>}
    </fieldset>}
  </section>;
}
