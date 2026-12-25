"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { toast } from "sonner";
import { usePathname, useSearchParams } from "next/navigation";
import { selectShopAction } from "@/app/(accounts)/shops/actions";
import { useTrackedTransition } from "@/lib/ux/pending";
import { Check, ChevronDown, FolderTree, LayoutGrid, Settings2, Star, Store, Plus, Users } from "lucide-react";
import { useRouter } from "@/lib/ux/router";
import { useLocale, useT } from "@/lib/i18n/client";
import { sharedSwitcher } from "@/lib/i18n/dictionaries/shared-switcher";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import type { OwnerPage } from "@/lib/owner-directory";
import { cn } from "@/lib/utils";
import type { ShopGroupView } from "@/lib/shop-groups";
import { Input } from "@/components/ui/input";

import { directoryPage, type ShopMenuEntry, type ShopPage, type SharedShop } from "@/lib/shop-directory";
export type { ShopMenuEntry } from "@/lib/shop-directory";
export type SwitcherOptions = {
  remote:boolean;
  groups:ShopGroupView[];
  groupId?:string;
  preferenceKey:string;
  shared?:SharedShop|null;
  hasShared?:boolean;
  allowed?:string[];
};
type Props = SwitcherOptions & {
  shops: ShopMenuEntry[];
  selectedId: string | null;
  desktop: boolean;
  onNavigate?: () => void;
};

const nameOf = (shop: ShopMenuEntry) => shop.name || "#" + shop.etsyShopId;
const row = "flex min-h-10 w-full items-center gap-2 rounded-md p-2 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary";
function favoritesFor(key: string) {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return new Set(Array.isArray(data) ? data.filter((x): x is string => typeof x === "string") : []);
  } catch { return new Set<string>(); }
}

type PageProps<T> = {
  term:string;
  filters:string;
  initial?:T;
  children:(pages:T[])=>ReactNode;
  more:string;
  retryLabel:string;
};

function RemotePages<T extends {more:boolean}>({term,filters,children,more,retryLabel,initial}:PageProps<T>) {
  const t=useT();
  const [pages,setPages]=useState<T[]>(initial?[initial]:[]);
  const [page,setPage]=useState(0);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    if(initial && !page)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const response=await fetch("/api/shops/directory",{
          method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
          body:JSON.stringify({...JSON.parse(filters),term,page}),
        });
        if(!response.ok)throw Error("Directory unavailable");
        const data:T=await response.json();
        if(!controller.signal.aborted)setPages(old=>[...old.slice(0,page),data]);
      } catch { if(!controller.signal.aborted)setFailed(true); }
    },term && !page ? 230 : 0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[term,filters,page,retry,initial]);
  return <>
    {!!pages.length && children(pages)}
    {failed?<button type="button" className={row} onClick={()=>{setFailed(false);setRetry(n=>n+1)}}>{retryLabel}</button>
      :pages.length<=page?<p role="status" className="p-2 text-muted-foreground text-sm">{t("shopGroups.loading")}</p>
      :pages.at(-1)?.more&&<button type="button" className={cn(row,"justify-center font-medium text-primary")} onClick={()=>setPage(page+1)}>{more}</button>}
  </>;
}

function Directory({remote,shops,groups,term,group=null,favorites,children}:{
  remote:boolean;shops:ShopMenuEntry[];groups:ShopGroupView[];term:string;group?:string|null;
  favorites:Set<string>;children:(v:ShopPage)=>ReactNode;
}){
  const t=useT();
  if(!remote)return children(directoryPage(shops,groups,{term,group,page:0,favorites:[...favorites]}));
  const filters=JSON.stringify({group,favorites:group||term ? [] : [...favorites].slice(-1000)});
  return <RemotePages<ShopPage> key={filters} term={term} filters={filters} retryLabel={t("shopGroups.retryLoad")} more={t("shopGroups.more")}>
    {pages=>children({...pages[pages.length-1],shops:pages.flatMap(p=>p.shops),groups:pages.flatMap(p=>p.groups),pinned:pages.flatMap(p=>p.pinned)})}
  </RemotePages>;
}

const heading = "px-2 py-1 text-xs font-semibold text-muted-foreground";
const badge = "max-w-28 shrink-0 truncate rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary";

export function SharedDirectory({term,selected,pending,choose,initial}:{
  term:string;selected:string|undefined;pending:boolean;choose:(key:string)=>void;initial?:OwnerPage;
}){
  const locale=useLocale(),d=sharedSwitcher[locale],labels=ownerLabels[locale];
  const [owner,setOwner]=useState("");
  const [desc,setDesc]=useState(false);
  const filters=JSON.stringify({mode:"owners",owner:owner||null,desc});
  return <RemotePages<OwnerPage> key={filters+term} term={term} filters={filters} more={d.more} retryLabel={d.retry}
    initial={!term && !desc && !owner ? initial : undefined}>
    {pages=>{
      const owners=pages[0].owners;
      const visible=new Map(pages.flatMap(page=>page.shops.map(shop=>[shop.id,shop] as const)));
      const groups=new Map<string,OwnerPage["shops"]>();
      for(const shop of visible.values()){
        const group=groups.get(shop.ownerKey)??[];
        group.push(shop);
        groups.set(shop.ownerKey,group);
      }
      return <>
        {(owners.length>1 || owner) && <div className="flex items-center gap-2 px-1 py-1.5">
          <select aria-label={labels.owner} value={owner} onChange={e=>setOwner(e.target.value)}
            className="h-9 min-w-0 max-w-xs flex-1 rounded-lg border bg-popover px-2 text-sm">
            <option value="">{labels.owners}</option>
            {owners.map(o=><option key={o.key} value={o.key}>{o.name}{o.name!==o.workspace?" · "+o.workspace:""}</option>)}
          </select>
          <button type="button" className="h-9 rounded-lg border px-3 text-sm hover:bg-accent"
            aria-label={labels.order+" · "+(desc?labels.descending:labels.ascending)} aria-pressed={desc}
            onClick={()=>setDesc(!desc)}>{desc?"Z → A":"A → Z"}</button>
        </div>}
        {!visible.size && <p role="status" className="p-2 text-sm text-muted-foreground">{term || owner ? d.noShared : d.empty}</p>}
        {owners.map(o=>{
          const items=groups.get(o.key);
          if(!items)return null;
          return <div key={o.key} className={cn("py-1",initial && "mt-3 rounded-xl border bg-card p-3")}>
            <h3 className="flex items-center gap-2 truncate px-2 py-1.5 text-sm font-semibold">
              <Users className="size-4 shrink-0 text-muted-foreground"/>
              <span className="truncate" title={o.name}>{o.name}</span>
              {o.name!==o.workspace && <span className="truncate text-xs font-normal text-muted-foreground">{o.workspace}</span>}
            </h3>
            <div className={cn(initial && "grid gap-1 sm:grid-cols-2")}>
            {items.map(shop=>{
              const active=selected===shop.id;
              return <button type="button" key={shop.id} disabled={pending} aria-pressed={active}
                title={[shop.name,o.name,o.workspace,shop.role||d.custom].join(" · ")}
                className={cn(row,"min-w-0",active && "bg-primary/5")} onClick={()=>choose("shared:"+shop.id)}>
                <Store className="size-4 shrink-0 text-muted-foreground"/>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">{shop.name}</span>
                  {shop.recent && !active && <span className="text-xs text-muted-foreground">{labels.recent}</span>}
                </span>
                <span className={badge}><span className="sr-only">{d.role}: </span>{shop.role || d.custom}</span>
                {active && <Check aria-label={labels.current} className="size-4 shrink-0 text-primary"/>}
              </button>;
            })}
            </div>
          </div>;
        })}
      </>;
    }}
  </RemotePages>;
}

export function ShopSwitcher({ remote, shops, groups, shared, hasShared, selectedId, groupId, preferenceKey, desktop, onNavigate }: Props) {
  const t = useT(), router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const [pending, start] = useTrackedTransition();
  const d=sharedSwitcher[useLocale()];
  const showShared=!!hasShared || !!shared;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(new Set<string>());
  const [favorites, setFavorites] = useState(new Set<string>());
  const selected = !shared && shops.find(shop => shop.id === selectedId);
  const group = !shared ? groups.find(g => g.id === groupId) : undefined;
  const label = shared?.name ?? group?.name ?? (selected ? nameOf(selected) : selectedId === "all" ? t("shops.all") : t("shops.choose"));
  const identity = shared ? [d.shared,label,shared.workspace,shared.role || d.custom].join(" · ") : label;
  const term = query.trim();
  const source = {remote,shops,groups,favorites};
  function toggleFavorite(id: string) {
    const next = new Set(favorites);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setFavorites(next);
    try { localStorage.setItem(preferenceKey, JSON.stringify([...next])); } catch { /* Keep in memory. */ }
  }
  function go(href: string) {
    setOpen(false);
    router.push(href);
    onNavigate?.();
  }
  function select(id: string) {
    start(async () => {
      const result = await selectShopAction(id, pathname + (params.size ? "?" + params.toString() : ""));
      if (result?.error) toast.error(result.error);
      else { setOpen(false); onNavigate?.(); }
    });
  }
  function entries(rows: ShopMenuEntry[]) {
    if (!rows.length) return <p className="p-2 text-xs text-muted-foreground">{t("shopGroups.empty")}</p>;
    return <>{rows.map(shop => <div key={shop.id} className="flex min-w-0 items-center">
      <button type="button" className={cn(row, "min-w-0 flex-1")} onClick={() => select(shop.id)} disabled={pending}>
        <Store className="size-4 shrink-0"/><span className="truncate">{nameOf(shop)}</span>
        {!shared && shop.id === selectedId && <Check className="ml-auto size-4 shrink-0 text-primary"/>}
      </button>
      <button type="button" className="p-2 rounded-md hover:bg-accent" aria-label={t("shopGroups.favorite") + " · " + nameOf(shop)}
        aria-pressed={favorites.has(shop.id)} onClick={() => toggleFavorite(shop.id)}>
        <Star className={cn("size-4 text-muted-foreground", favorites.has(shop.id) && "fill-amber-400 text-amber-500")}/>
      </button>
    </div>)}
    </>;
  }
  return <div className={cn("shrink-0 px-3 pt-3", desktop && "sb-collapsed:px-2")}>
    <Popover.Root open={open} onOpenChange={value => {
      if (value) { setQuery(""); setFavorites(favoritesFor(preferenceKey)); }
      setOpen(value);
    }}>
      <Popover.Trigger data-testid="shop-switcher" disabled={pending} aria-busy={pending} aria-label={t("shops.choose") + " · " + identity} title={identity}
        className={cn("group flex w-full items-center gap-2.5 rounded-xl border border-sidebar-border bg-sidebar-accent/30 px-2.5 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent/60", desktop && "sb-collapsed:justify-center sb-collapsed:px-0")}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">{shared ? <Users className="size-4"/> : group ? <FolderTree className="size-4"/> : <Store className="size-4"/>}</span>
        <span className={cn("min-w-0 flex-1 text-left", desktop && "sb-collapsed:sr-only")}>
          <span className="block truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{shared ? d.shared : d.mine}</span>
          <span className="block truncate font-semibold">{label}</span>
          {shared && <span className="mt-0.5 flex items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{shared.workspace}</span>
            <span className={cn(badge,"max-w-[48%]")}>{shared.role || d.custom}</span>
          </span>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground", desktop && "sb-collapsed:hidden")}/>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={5} className="z-50">
          <Popover.Popup className="flex max-h-[min(75svh,var(--available-height))] w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg">
            <Popover.Title className="sr-only">{t("shops.choose")}</Popover.Title>
            <Input type="search" className="shrink-0" maxLength={100} aria-label={showShared ? d.search : t("shopGroups.search")} placeholder={showShared ? d.search : t("shopGroups.search")} value={query} onChange={e => setQuery(e.target.value)}/>
            <div className="flex min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain">
              <section aria-label={d.mine} className="flex min-h-24 flex-col">
                <div className="flex shrink-0 items-center justify-between">
                  <h2 className={heading}>{d.mine}</h2>
                  <button type="button" className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium text-primary hover:bg-accent focus-visible:ring-2" onClick={()=>go("/shops?view=manage")}>
                    <Plus className="size-3.5"/>{d.add}
                  </button>
                </div>
                <div className="min-h-0 overflow-y-auto">
                  {!term && <button type="button" className={row} onClick={() => select("all")} disabled={pending}>
                    <LayoutGrid className="size-4"/>{t("shops.all")}{selectedId === "all" && !group && !shared && <Check className="ml-auto size-4 text-primary"/>}
                  </button>}
                  {open&&<Directory key={term} {...source} term={term}>
                  {({pinned,groups:found,shops:matching,hasGroups,total})=><>
                  {!term && !!pinned.length && <section><h3 className="p-2 text-xs font-medium uppercase text-muted-foreground">{t("shopGroups.favorites")}</h3>{entries(pinned)}</section>}
                  {found.map(g =>
                    <details key={g.id} className="group" onToggle={event => {
                      const show = event.currentTarget.open;
                      setExpanded(previous => {
                        const next = new Set(previous);
                        if (show) next.add(g.id);
                        else next.delete(g.id);
                        return next;
                      });
                    }}>
                      <summary className="flex items-center gap-1 list-none">
                        <button type="button" className={cn(row, "min-w-0 flex-1", !shared && groupId === g.id && "bg-primary/10 font-semibold")} disabled={pending} onClick={e => { e.preventDefault(); select("group:" + g.id); }}>
                          <FolderTree className="size-4 shrink-0"/><span className="truncate">{g.name}</span>
                        </button>
                        <span className="p-2 cursor-pointer" aria-label={g.name}><ChevronDown className="size-4 group-open:rotate-180"/></span>
                      </summary>
                      <div className="pl-3">{expanded.has(g.id) && <Directory {...source} term="" group={g.id}>{data=>entries(data.shops)}</Directory>}</div>
                    </details>)}
                  {term || !hasGroups ? (matching.length ? entries(matching) : found.length?null:<p className="p-2 text-sm text-muted-foreground">{t("shopGroups.noResults")}</p>) :
                    <details open={!!total}><summary className="cursor-pointer p-2 text-sm">{t("shopGroups.ungrouped")} ({total})</summary>{entries(matching)}</details>}
                  </>}</Directory>}
                </div>
              </section>
              {showShared && <section aria-label={d.shared} className="flex min-h-40 flex-col border-t pt-1">
                <h2 className={heading}>{d.shared}</h2>
                <div className="min-h-0 overflow-y-auto">
                  {open && <SharedDirectory key={preferenceKey} term={term} selected={shared?.id} pending={pending} choose={select}/>}
                </div>
              </section>}
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-1 border-t pt-1">
              <button type="button" className={cn(row,"text-xs")} onClick={() => go("/groups")}><FolderTree className="size-4"/>{t("shopGroups.title")}</button>
              <button type="button" className={cn(row,"text-xs")} onClick={() => go("/shops?view=manage")}><Settings2 className="size-4"/>{t("shops.manage")}</button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
