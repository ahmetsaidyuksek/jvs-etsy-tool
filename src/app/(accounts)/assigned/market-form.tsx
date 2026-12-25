"use client";

import { useActionState, useState } from "react";
import type { MarketAction, MarketReply } from "@/lib/team/market";
import { marketLabels } from "@/lib/i18n/dictionaries/market";
import type { Locale } from "@/lib/i18n/config";

export function MarketForm({ task, locale, choices, action, canApply }: {
  task: MarketAction;
  locale: Locale;
  choices?: { id: string; label: string }[] | null;
  canApply: boolean;
  action: (previous: MarketReply | null, form: FormData) => Promise<MarketReply>;
}) {
  const d = marketLabels[locale];
  const [reply, send, pending] = useActionState(action, null);
  const [record, select] = useState("");
  const [filter, setFilter] = useState("active");
  const [changed, reset] = useState(false);
  const [button, hint] = {
    "sales.buyer": [d.lookup, d.lookupHint],
    "sections.sync": [d.refresh, d.sectionHint],
    "sync.preview": [d.check, d.statusHint],
    "sync.apply": [d.apply, d.statusHint],
    "listings.push": [d.prepare, d.draftHint],
  }[task];
  return <div className="space-y-3 rounded-lg border p-4">
    <p className="text-sm text-muted-foreground">{hint}</p>
    {choices === null ? <p>{d.blocked}</p> : choices?.length === 0 ? <p>{d.emptyList}</p> :
      <form action={send} onSubmit={() => reset(false)}>
        {task === "sync.preview" && <div className="flex w-full flex-wrap items-center gap-2">
          <label className="flex items-center gap-2">{d.status}
            <select name="state" value={filter} disabled={pending} className="rounded-md border bg-background px-3 py-2"
              onChange={e => { setFilter(e.currentTarget.value); reset(true); }}>
              {(["active", "inactive", "draft", "expired", "sold_out"] as const).map(value =>
                <option value={value} key={value}>{d[value]}</option>)}
            </select>
          </label>
          {!changed && reply?.batch && <>
            <button type="submit" name="direction" value="previous" className="underline disabled:opacity-40"
              disabled={pending || reply.batch.page <= 1}>{d.previous}</button>
            <span>{d.page} {reply.batch.page} / {reply.batch.pages}</span>
            <button type="submit" name="direction" value="next" className="underline disabled:opacity-40"
              disabled={pending || reply.batch.page >= reply.batch.pages}>{d.next}</button>
          </>}
        </div>}
        {choices && <select required name="record" className="w-full rounded-md border bg-background px-3 py-2"
          disabled={pending} value={record} onChange={e => { select(e.currentTarget.value); reset(true); }}
          aria-label={task === "sales.buyer" ? d.order : d.listing}>
          <option value="">{task === "sales.buyer" ? d.order : d.listing}</option>
          {choices.map(item => <option value={item.id} key={item.id}>{item.label}</option>)}
        </select>}
        <button type="submit" disabled={pending} className="rounded-md border px-3 py-2 disabled:opacity-50">{pending ? d.pending : button}</button>
        {!changed && reply?.confirmation && (task === "listings.push" || canApply) &&
          <button disabled={pending} type="submit" name="confirm" value="yes" className="rounded-md bg-primary px-3 py-2 text-primary-foreground">
            {task === "listings.push" ? d.create : d.apply}
          </button>}
      </form>}
    {!pending && !changed && reply?.batch && reply.batch.changes.length > 0 &&
      <ul className="max-h-52 overflow-auto rounded-lg border p-3 text-xs">
        {reply.batch.changes.map(change => <li className="flex justify-between gap-2 py-1" key={change.id}>
          <span>#{change.id}</span>
          <span>{change.from} → {d[reply.batch!.state]}</span>
        </li>)}
      </ul>}
    {!changed && !pending && reply && <p role="status" className={reply.result === "blocked" ? "text-destructive" : "font-medium"}>
      {d[reply.result]} {reply.info ?? reply.count}
    </p>}
  </div>;
}
