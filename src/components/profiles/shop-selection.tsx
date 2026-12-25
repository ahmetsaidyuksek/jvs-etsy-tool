"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveVariationChoice } from "@/app/(dashboard)/profiles/shop-actions";
import { profileVariations } from "@/lib/i18n/dictionaries/profile-variations";
import { applySelection } from "@/lib/profiles/shop-variations";
import type { shopVariationSettings } from "@/lib/profiles/variation-service";
import type { Locale } from "@/lib/i18n/config";

type Props = {
  profileId: string;
  expectedShop: string;
  locale: Locale;
  view: Awaited<ReturnType<typeof shopVariationSettings>>;
};
const field = "w-full rounded-md border bg-background px-3 py-2";

export function ShopSelection({ profileId, expectedShop, locale, view }: Props) {
  const t = profileVariations[locale];
  const { model, groups, writable, pending, local, conflict } = view;
  const [state, submit, busy] = useActionState(saveVariationChoice.bind(null, profileId, expectedShop), "");
  const [source, setSource] = useState(local ? (local.length ? "custom" : "template") : pending ? "" : "inherit");
  const [group, setGroup] = useState(writable[0]?.id ?? "");
  const selected = source === "group" ? writable.find(g => g.id === group)?.choice : view.choice;
  return <details open={pending || state !== ""} className="my-4 rounded-lg border p-3 text-sm">
    <summary className="cursor-pointer font-semibold">{t.title}</summary>
    <p className="my-3 text-muted-foreground">{t.hint}</p>
    {pending && <p role="alert" className="my-3 font-medium text-destructive">{t.conflict}</p>}
    {groups.map(g => <p key={g.id} className="my-1 break-words"><strong>{g.name}</strong> · {g.choice?.map(a => a.values.join(", ")).join(" / ") || "—"}</p>)}
    <form className="mt-3 space-y-4" action={submit}>
      <input type="hidden" name="revision" value={view.revision}/>
      <label className="grid gap-1">{t.source}
        <select required className={field} name="source" value={source} onChange={e => setSource(e.target.value)}>
          <option value="" disabled>—</option>
          {!conflict && <option value="inherit">{t.inherit}</option>}
          <option value="template">{t.template}</option>
          {!!model.variations.length && <option value="custom">{t.custom}</option>}
          {groups.map(g => g.choice && applySelection(model, g.choice) &&
            <option key={g.id} value={"copy:" + g.id}>{t.copy} · {g.name}</option>)}
          {writable.length > 0 && <option value="group">{t.defaults}</option>}
        </select>
      </label>
      {source === "group" && <label className="grid gap-1">{t.defaults}
        <select name="group" className={field} required value={group} onChange={e => setGroup(e.target.value)}>
          {writable.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>}
      {(source === "custom" || source === "group") && <div key={source + group} className="space-y-3">
        {model.variations.map((axis,i) => <fieldset key={i} className="max-h-56 overflow-auto rounded-lg border p-3">
          <legend className="px-1 font-medium">{axis.name}</legend>
          <div className="flex flex-wrap gap-2">
            {axis.values.map(v => <label key={v.value} className="flex items-center gap-2 rounded-lg border px-3 py-2 has-checked:bg-primary/5">
              <input type="checkbox" name={"axis:" + i} value={v.value}
                defaultChecked={!selected?.length || !!selected[i]?.values.includes(v.value)}/>{v.value}
            </label>)}
          </div>
        </fieldset>)}
        {source === "group" && <>
          <label className="flex items-center gap-2"><input type="checkbox" name="clear" value="yes"/>{t.reset}</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="confirm" value="yes" required/>{t.confirm}</label>
        </>}
      </div>}
      <Button type="submit" disabled={!source || busy}>{t.save}</Button>
      {state && <p role="status" className={state === "invalid" ? "text-destructive" : "text-muted-foreground"}>{state === "invalid" ? t.invalid : t.success}</p>}
    </form>
  </details>;
}
