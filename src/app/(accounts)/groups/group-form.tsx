"use client";

import { useActionState, useState } from "react";
import Link from "@/components/ui/navigation-link";
import { Plus, Save, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { saveShopGroup } from "./actions";
import {useLocale} from "@/lib/i18n/client";
import {tagLabels} from "@/lib/i18n/dictionaries/tags";

type Shop = { id: string; name: string; archived: boolean };
type Group = { id: string; name: string; shopIds: string[]; version: string; linked:boolean; preserve:boolean; grants: string[] };
const check = "mt-0.5 size-4 shrink-0 accent-primary";

export function NewGroup({catalog,brands,names}:{catalog:string[];brands:string[];names:string[]}) {
  const t = useT();
  const d=tagLabels[useLocale()];
  const [name,setName]=useState("");
  const suggestions:[string,string[]][]=[
    [d.catalog,catalog],[d.category,["Apparel","Apparel / T-shirts","Apparel / Hoodies","Jewelry","Jewelry / Necklaces",
      "Jewelry / Bracelets","Home & Living","Home & Living / Doormats","Accessories","Drinkware","Drinkware / Mugs",
      "Wall Art","Seasonal","Seasonal / Ornaments","Stationery","Digital"]],
    [d.niche,["Pets","Gaming","Christian","Sports"]],[d.style,["Minimalist","Vintage","Retro"]],
    [d.occasion,["Christmas","Halloween","Wedding"]],[d.audience,["Women","Men","Kids"]],
    [d.brand,[...brands,"Bella Canvas","Gildan","Comfort Colors"]],
  ];
  const used=new Set(names.map(n=>n.toLowerCase()));
  const [error, submit, pending] = useActionState(saveShopGroup, null);
  return <form action={submit} className="space-y-3">
    <select className="h-9 w-full min-w-0 rounded-lg border bg-background px-2 text-sm" aria-label={d.presets}
      value="" onChange={e=>setName(e.target.value)}>
      <option value="">{d.presets}</option>
      {suggestions.map(([family,items])=><optgroup key={family} label={family}>
        {[...new Set(items)].filter(n=>n.length<=64&&!used.has(n.toLowerCase())).map(n=><option key={n} value={n}>{n}</option>)}
      </optgroup>)}
    </select>
    <Label htmlFor="new-group">{t("shopGroups.name")}</Label>
    <Input id="new-group" name="name" maxLength={64} value={name} onChange={e=>setName(e.target.value)} placeholder={d.custom} required />
    <Button type="submit" name="operation" value="create" busy={pending} className="w-full"><Plus />{t("shopGroups.create")}</Button>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </form>;
}

export function GroupForm({ group, shops }: { group: Group; shops: Shop[] }) {
  const t = useT();
  const [error, submit, pending] = useActionState(saveShopGroup, null);
  const [selected, setSelected] = useState(new Set(group.shopIds));
  const [resources, setResources] = useState(false);
  const [query, setQuery] = useState("");
  const original = new Set(group.shopIds);
  const added = shops.filter(s => selected.has(s.id) && !original.has(s.id));
  const removed = shops.filter(s => original.has(s.id) && !selected.has(s.id));
  const impact = group.grants.length > 0 && (added.length > 0 || removed.length > 0);
  const version = <><input type="hidden" name="id" value={group.id}/><input type="hidden" name="version" value={group.version}/></>;
  const grants = <ul className="max-h-52 overflow-auto text-sm divide-y">
    {group.grants.map((name, i) => <li key={i} className="break-words py-2">{name}</li>)}
  </ul>;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center gap-2 border-b pb-3">
      <Button variant={!resources ? "secondary" : "ghost"} aria-pressed={!resources} onClick={() => setResources(false)}>{t("shopGroups.members")} ({selected.size})</Button>
      <Button variant={resources ? "secondary" : "ghost"} aria-pressed={resources} onClick={() => setResources(true)}>{t("shopGroups.resources")} ({group.grants.length})</Button>
    </div>
    <section hidden={!resources} className="space-y-3">
      {group.grants.length ? grants : <p className="text-sm text-muted-foreground">{t("shopGroups.noResources")}</p>}
      <Link className={buttonVariants({ variant: "outline" })} href={"/groups?tab=resources&tag=" + encodeURIComponent(group.id)}>{t("shopGroups.library")}</Link>
    </section>
    <div hidden={resources} className="space-y-5">
      <form action={submit} className="space-y-4">
        {version}
        <Label htmlFor="group-name">{t("shopGroups.name")}</Label>
        <Input id="group-name" name="name" maxLength={64} required defaultValue={group.name} />
        <Input type="search" aria-label={t("shopGroups.search")} placeholder={t("shopGroups.search")} value={query} onChange={e => setQuery(e.target.value)} />
        <div className="grid max-h-72 gap-2 overflow-auto sm:grid-cols-2">
          {shops.map(shop => {
            const member = selected.has(shop.id);
            return <label key={shop.id} hidden={!shop.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())}
              className="flex gap-2 items-start cursor-pointer rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5">
              <input type="checkbox" name="shop" value={shop.id} checked={member} disabled={shop.archived && !original.has(shop.id)}
                className={check} onChange={() => {
                  const updated = new Set(selected);
                  if (member) updated.delete(shop.id);
                  else updated.add(shop.id);
                  setSelected(updated);
                }}/>
              <span className="break-all">{shop.name}{shop.archived && " · " + t("shops.archived")}</span>
            </label>;
          })}
        </div>
        {impact && <fieldset key={JSON.stringify([...selected])} className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-3 text-sm">
          {added.length > 0 && <div><p className="font-semibold">{t("shopGroups.gains")}</p>{added.map(s => s.name).join(", ")}</div>}
          {removed.length > 0 && <div><p className="font-semibold">{t("shopGroups.loses")}</p>{removed.map(s => s.name).join(", ")}</div>}
          {grants}
          {removed.length > 0 && group.preserve && <label className="flex gap-2"><input type="checkbox" className={check} name="preserve" value="yes"/>{t("shopGroups.keep")}</label>}
          <label className="flex gap-2"><input type="checkbox" className={check} required name="acknowledge" value="yes"/>{t("shopGroups.confirm")}</label>
        </fieldset>}
        <Button type="submit" name="operation" value="update" busy={pending}><Save/>{t("shopGroups.save")}</Button>
      </form>
      <details className="border-t pt-4">
        <summary className="cursor-pointer text-sm text-destructive">{t("shopGroups.remove")}</summary>
        {group.linked ? <p className="mt-3 text-sm">{t("shopGroups.linked")}</p> :
          <form action={submit} className="mt-3 space-y-3">
            {version}<input type="hidden" name="name" value={group.name}/>
            <label className="flex gap-2 text-sm"><input type="checkbox" className={check} name="acknowledge" value="yes" required/>{t("shopGroups.confirmDelete")}</label>
            <Button variant="destructive" type="submit" name="operation" value="delete" busy={pending}><Trash2/>{t("shopGroups.remove")}</Button>
          </form>}
      </details>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </div>;
}
