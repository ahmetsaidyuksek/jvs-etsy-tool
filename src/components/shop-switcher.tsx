"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { toast } from "sonner";
import { usePathname, useSearchParams } from "next/navigation";
import { selectShopAction } from "@/app/(accounts)/shops/actions";
import { useTrackedTransition } from "@/lib/ux/pending";
import { ArrowDownAZ, ArrowDownZA, Check, ChevronDown, ChevronRight, FolderTree, LayoutGrid, Settings2, Star, Store, Plus, Users } from "lucide-react";
import { useRouter } from "@/lib/ux/router";
import { useLocale, useT } from "@/lib/i18n/client";
import { sharedSwitcher } from "@/lib/i18n/dictionaries/shared-switcher";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import type { OwnerPage } from "@/lib/owner-directory";
import { cn } from "@/lib/utils";
import type { ShopGroupView } from "@/lib/shop-groups";
import { Input } from "@/components/ui/input";
import Link from "@/components/ui/navigation-link";

import { directoryPage, pageSize, type ShopMenuEntry, type ShopPage, type SharedShop } from "@/lib/shop-directory";
export type { ShopMenuEntry } from "@/lib/shop-directory";
export type SwitcherOptions = {
  remote:boolean;
  groups:ShopGroupView[];
  groupId?:string;
  preferenceKey:string;
  shared?:(SharedShop & {ownerKey:string})|null;
  overview?:{key:string;name:string};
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
      :more && pages.at(-1)?.more&&<button type="button" className={cn(row,"justify-center font-medium text-primary")} onClick={()=>setPage(page+1)}>{more}</button>}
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

type Owner = OwnerPage["owners"][number];
type ShopListProps = {selected?:string;pending:boolean;choose:(key:string)=>void;wide:boolean};

function OwnerShops({owner,items,selected,pending,choose,wide}:ShopListProps & {
  owner:Owner;items:OwnerPage["shops"];
}){
  const locale=useLocale(),d=sharedSwitcher[locale],labels=ownerLabels[locale];
  if(!items.length)return <p role="status" className="p-2 text-sm text-muted-foreground">{d.empty}</p>;
  return <div className={cn(wide && "grid gap-1 sm:grid-cols-2")}>
    {items.map(shop=>{
      const active=selected===shop.id;
      return <button type="button" key={shop.id} disabled={pending} aria-pressed={active}
        title={[shop.name,owner.name,owner.workspace,shop.role||d.custom].join(" · ")}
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
  </div>;
}

function uniqueShops(pages:OwnerPage[]){
  return [...new Map(pages.flatMap(page=>page.shops.map(shop=>[shop.id,shop] as const))).values()];
}

function OwnerGroup({owner,items,searching,defaultOpen,duplicate,onNavigate,overview,...list}:ShopListProps & {
  onNavigate?:()=>void;overview?:string;
  owner:Owner;items:OwnerPage["shops"];searching:boolean;defaultOpen:boolean;duplicate:boolean;
}){
  const d=sharedSwitcher[useLocale()];
  const [open,setOpen]=useState(defaultOpen);
  const t=useT();
  const panel=useId();
  const label=duplicate && owner.workspace!==owner.name ? owner.name+" · "+owner.workspace : owner.name;
  // Reuse a full first page. A partial slice at the page boundary must be
  // fetched from offset zero for this owner so that no shop gets skipped.
  const complete=searching || items.length>=owner.count;
  return <div className={cn(list.wide && "rounded-xl border bg-card p-1.5")}>
    <h3>
      <button type="button" aria-expanded={open} aria-controls={panel} onClick={()=>setOpen(v=>!v)}
        className={cn(row,"font-semibold",list.wide && "px-3 py-2.5")}>
        <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground",open && "rotate-90")}/>
        <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
        <span className="min-w-6 rounded-full bg-muted px-2 py-0.5 text-center text-xs font-medium tabular-nums text-muted-foreground">{owner.count}</span>
      </button>
    </h3>
    <div id={panel} hidden={!open} className="mb-1 ml-4 border-l pl-1.5">
      {open && <Link href={"/managed?owner="+owner.key} onClick={onNavigate}
        aria-current={overview===owner.key?"page":undefined}
        className={cn(row,"font-medium text-primary aria-[current=page]:bg-primary/5")}>
        <LayoutGrid className="size-4"/>{t("shops.all")}
        {overview===owner.key && <Check className="ml-auto size-4"/>}
      </Link>}
      {open && (complete ? <OwnerShops {...list} owner={owner} items={items}/> :
        <RemotePages<OwnerPage> term="" filters={JSON.stringify({mode:"owners",owner:owner.key,desc:false})}
          initial={items.length===pageSize?{shops:items,owners:[owner],total:owner.count,more:true}:undefined}
          more={d.more} retryLabel={d.retry}>
          {pages=><OwnerShops {...list} owner={owner} items={uniqueShops(pages)}/>}
        </RemotePages>)}
    </div>
  </div>;
}

export function SharedDirectory({term,selected,activeOwner,pending,choose,initial,onNavigate,overview}:{
  onNavigate?:()=>void;overview?:string;
  term:string;selected?:string;activeOwner?:string;pending:boolean;choose:(key:string)=>void;initial?:OwnerPage;
}){
  const locale=useLocale(),d=sharedSwitcher[locale],labels=ownerLabels[locale];
  const [desc,setDesc]=useState(false);
  const Sort=desc?ArrowDownZA:ArrowDownAZ;
  const order=labels.order+" · "+(desc?labels.descending:labels.ascending);
  const wide=!!initial;
  const searching=!!term;
  const filters=JSON.stringify({mode:"owners",owner:null,desc:searching && desc});
  return <section aria-label={d.shared} className={wide?"space-y-2 border-t pt-4":"flex min-h-28 flex-col border-t pt-1"}>
    <div className="flex shrink-0 items-center justify-between">
      <h2 className={wide?"text-lg font-semibold":heading}>{d.shared}</h2>
      <button type="button" className="grid size-9 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2"
        aria-label={order} title={order} aria-pressed={desc} onClick={()=>setDesc(v=>!v)}><Sort className="size-4"/></button>
    </div>
    <div className={wide?"space-y-2":"min-h-0 overflow-y-auto"}>
      <RemotePages<OwnerPage> key={filters+term} term={term} filters={filters} more={searching?d.more:""} retryLabel={d.retry}
        initial={!searching ? initial : undefined}>
        {pages=>{
          const owners=pages[0].owners;
          const groups=new Map<string,OwnerPage["shops"]>();
          const names=new Set<string>(),duplicates=new Set<string>();
          for(const owner of owners){
            if(names.has(owner.name))duplicates.add(owner.name);
            names.add(owner.name);
          }
          for(const shop of uniqueShops(pages)){
            const group=groups.get(shop.ownerKey)??[];
            group.push(shop);
            groups.set(shop.ownerKey,group);
          }
          if(!groups.size)return <p role="status" className="p-2 text-sm text-muted-foreground">{searching?d.noShared:d.empty}</p>;
          const ordered=!searching && desc ? [...owners].reverse() : owners;
          return ordered.map(owner=>{
            const items=groups.get(owner.key)??[];
            if(searching && !items.length)return null;
            return <OwnerGroup key={owner.key} owner={owner} items={items} searching={searching} wide={wide}
              overview={overview} onNavigate={onNavigate}
              defaultOpen={searching || activeOwner===owner.key} duplicate={duplicates.has(owner.name)}
              selected={selected} pending={pending} choose={choose}/>;
          });
        }}
      </RemotePages>
    </div>
  </section>;
}

export function ShopSwitcher({ remote, shops, groups, shared, overview, hasShared, selectedId, groupId, preferenceKey, desktop, onNavigate }: Props) {
  const t = useT(), router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const [pending, start] = useTrackedTransition();
  const d=sharedSwitcher[useLocale()];
  const showShared=!!hasShared || !!shared || !!overview;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(new Set<string>());
  const [favorites, setFavorites] = useState(new Set<string>());
  const selected = !shared && shops.find(shop => shop.id === selectedId);
  const group = !shared ? groups.find(g => g.id === groupId) : undefined;
  const label = overview ? t("shops.all") : shared?.name ?? group?.name ?? (selected ? nameOf(selected) : selectedId === "all" ? t("shops.all") : t("shops.choose"));
  const identity = overview ? [d.shared,overview.name,label].join(" · ") : shared ? [d.shared,label,shared.workspace,shared.role || d.custom].join(" · ") : label;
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
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">{overview ? <LayoutGrid className="size-4"/> : shared ? <Users className="size-4"/> : group ? <FolderTree className="size-4"/> : <Store className="size-4"/>}</span>
        <span className={cn("min-w-0 flex-1 text-left", desktop && "sb-collapsed:sr-only")}>
          <span className="block truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{shared || overview ? d.shared : d.mine}</span>
          <span className="block truncate font-semibold">{label}</span>
          {overview && <span className="block truncate text-xs text-muted-foreground">{overview.name}</span>}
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
              {showShared && open && <SharedDirectory key={preferenceKey} term={term} selected={shared?.id}
                activeOwner={overview?.key??shared?.ownerKey} pending={pending} choose={select} overview={overview?.key}
                onNavigate={()=>{setOpen(false);onNavigate?.();}}/>}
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
