"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Popover } from "@base-ui/react/popover";
import { toast } from "sonner";
import { usePathname, useSearchParams } from "next/navigation";
import { selectShopAction } from "@/app/(accounts)/shops/actions";
import { useTrackedTransition } from "@/lib/ux/pending";
import { Check, ChevronDown, FolderTree, LayoutGrid, Settings2, Star, Store } from "lucide-react";
import { useRouter } from "@/lib/ux/router";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";
import type { ShopGroupView } from "@/lib/shop-groups";
import { Input } from "@/components/ui/input";

import { directoryPage, type ShopMenuEntry, type ShopPage } from "@/lib/shop-directory";
export type { ShopMenuEntry } from "@/lib/shop-directory";
export type SwitcherOptions = { remote:boolean; groups: ShopGroupView[]; groupId?: string; preferenceKey: string };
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

function Directory({remote,shops,groups,term,group=null,favorites,children}:{
  remote:boolean;shops:ShopMenuEntry[];groups:ShopGroupView[];term:string;group?:string|null;
  favorites:Set<string>;children:(v:ShopPage)=>ReactNode;
}){
  const t=useT();
  const [pages,setPages]=useState<ShopPage[]>([]);
  const [page,setPage]=useState(0);
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const pins=group||term?"[]":JSON.stringify([...favorites].slice(-1000));
  useEffect(()=>{
    if(!remote)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const response=await fetch("/api/shops/directory",{
          method:"POST",headers:{"Content-Type":"application/json"},signal:controller.signal,
          body:JSON.stringify({group,term,page,favorites:JSON.parse(pins)}),
        });
        if(!response.ok)throw Error("Directory unavailable");
        const data:ShopPage=await response.json();
        if(!controller.signal.aborted)setPages(old=>[...old.slice(0,page),data]);
      } catch { if(!controller.signal.aborted)setFailed(true); }
    },term && !page ? 230 : 0);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[remote,term,group,page,pins,retry]);
  if(!remote)return children(directoryPage(shops,groups,{term,group,page:0,favorites:[...favorites]}));
  const last=pages.at(-1);
  return <>
    {last&&children({...last,shops:pages.flatMap(p=>p.shops),groups:pages.flatMap(p=>p.groups),pinned:pages.flatMap(p=>p.pinned)})}
    {failed?<button type="button" className={row} onClick={()=>{setFailed(false);setRetry(n=>n+1)}}>{t("shopGroups.retryLoad")}</button>
      :pages.length<=page?<p role="status" className="p-2 text-muted-foreground text-sm">{t("shopGroups.loading")}</p>
      :last?.more&&<button type="button" className={row} onClick={()=>setPage(page+1)}>{t("shopGroups.more")}</button>}
  </>;
}

export function ShopSwitcher({ remote, shops, groups, selectedId, groupId, preferenceKey, desktop, onNavigate }: Props) {
  const t = useT(), router = useRouter(), pathname = usePathname(), params = useSearchParams();
  const [pending, start] = useTrackedTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState(new Set<string>());
  const [favorites, setFavorites] = useState(new Set<string>());
  const selected = shops.find(shop => shop.id === selectedId);
  const group = groups.find(g => g.id === groupId);
  const label = group?.name ?? (selected ? nameOf(selected) : selectedId === "all" ? t("shops.all") : t("shops.choose"));
  const term = query.trim().toLocaleLowerCase();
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
        {shop.id === selectedId && <Check className="ml-auto size-4 shrink-0 text-primary"/>}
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
      <Popover.Trigger data-testid="shop-switcher" disabled={pending} aria-busy={pending} aria-label={t("shops.choose") + " · " + label} title={label}
        className={cn("group flex w-full items-center gap-2.5 rounded-xl border border-sidebar-border bg-sidebar-accent/30 px-2.5 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent/60", desktop && "sb-collapsed:justify-center sb-collapsed:px-0")}>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/12 text-primary">{group ? <FolderTree className="size-4"/> : <Store className="size-4"/>}</span>
        <span className={cn("min-w-0 flex-1 text-left", desktop && "sb-collapsed:sr-only")}>
          <span className="block truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{t("shops.workspaceShops")}</span>
          <span className="block truncate font-semibold">{label}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground", desktop && "sb-collapsed:hidden")}/>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={5} className="z-50">
          <Popover.Popup className="flex max-h-[min(75svh,var(--available-height))] w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg">
            <Popover.Title className="sr-only">{t("shops.choose")}</Popover.Title>
            <Input type="search" maxLength={100} aria-label={t("shopGroups.search")} placeholder={t("shopGroups.search")} value={query} onChange={e => setQuery(e.target.value)}/>
            <div className="overflow-auto">
              {!term && <button type="button" className={row} onClick={() => select("all")} disabled={pending}>
                <LayoutGrid className="size-4"/>{t("shops.all")}{selectedId === "all" && !group && <Check className="ml-auto size-4 text-primary"/>}
              </button>}
              {open&&<Directory key={JSON.stringify([term,term?[]:[...favorites]])} {...source} term={term}>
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
                    <button type="button" className={cn(row, "min-w-0 flex-1", groupId === g.id && "bg-primary/10 font-semibold")} disabled={pending} onClick={e => { e.preventDefault(); select("group:" + g.id); }}>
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
            <div className="border-t pt-1">
              <button type="button" className={row} onClick={() => go("/groups")}><FolderTree className="size-4"/>{t("shopGroups.title")}</button>
              <button type="button" className={row} onClick={() => go("/shops?view=manage")}><Settings2 className="size-4"/>{t("shops.manage")}</button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  </div>;
}
