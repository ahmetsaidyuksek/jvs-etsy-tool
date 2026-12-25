"use client";
import { useRouter } from "@/lib/ux/router";
import { Check, ChevronUp, Globe, LogOut, UserRound, Loader2, UserPlus, Users, ChevronsUpDown, ArrowLeftRight, Fingerprint, LayoutGrid } from "lucide-react";
import { ownerLabels } from "@/lib/i18n/dictionaries/owner-workspace";
import { cn } from "@/lib/utils";
import { AccountIdentity, useBrowserAccounts } from "./browser-accounts";
import type { BrowserAccounts } from "@/lib/auth/browser-accounts";
import { isNavActive, type NavItem } from "@/lib/nav";
import { changeLocale, useLocale, useT } from "@/lib/i18n/client";
import { accountLabel, initials } from "@/lib/auth/profile";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger } from "@/components/ui/dropdown-menu";

type Profile={firstName:string;lastName:string;displayName:string|null;email:string};
export type SidebarProfile=Profile & { accounts: BrowserAccounts };
export function ProfileAvatar({profile,className}:{profile:Profile;className?:string}){
  return <span data-slot="profile-avatar" aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary font-semibold text-sm ring-1 ring-primary/15",className)}>{initials(profile)}</span>;
}
const itemClass="cursor-pointer gap-2.5 rounded-lg px-2.5 py-2.5";
const triggerClass="inline-flex h-9 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary";
function Languages(){
  const locale=useLocale(), t=useT();
  const names={en:"English",tr:"Türkçe"};
  return <DropdownMenuSub>
    <DropdownMenuSubTrigger className={itemClass}><Globe/>{t("header.language")}<span className="ml-auto text-xs text-muted-foreground">{names[locale]}</span></DropdownMenuSubTrigger>
    <DropdownMenuSubContent className="w-44 rounded-lg p-1.5">
      {(["en","tr"] as const).map(lang=><DropdownMenuItem key={lang} className={itemClass} onClick={()=>{if(locale!==lang)changeLocale(lang);}}>{names[lang]}{locale===lang&&<Check className="ml-auto size-4 text-primary"/>}</DropdownMenuItem>)}
    </DropdownMenuSubContent>
  </DropdownMenuSub>;
}

export function QuickMenu({items,pathname,onNavigate,desktop}:{items:NavItem[];pathname:string;onNavigate?:()=>void;desktop:boolean}){
  const t=useT(),d=ownerLabels[useLocale()],router=useRouter();
  return <div data-slot="account-menu-footer" className={cn("shrink-0 border-t border-sidebar-border bg-sidebar p-3",desktop&&"sb-collapsed:px-2")}>
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" title={d.quick} aria-label={d.quick} data-testid="quick-menu"
        className={cn("flex w-full items-center gap-3 rounded-xl border border-sidebar-border bg-sidebar-accent/25 p-2.5 text-sm hover:bg-sidebar-accent/70",desktop&&"sb-collapsed:justify-center")}/>}>
        <LayoutGrid className="size-4 shrink-0 text-primary"/><span className={cn("flex-1 text-left font-semibold",desktop&&"sb-collapsed:sr-only")}>{d.quick}</span>
        <ChevronUp className={cn("size-4 text-muted-foreground",desktop&&"sb-collapsed:hidden")}/>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={6} className="w-72 max-w-[calc(100vw-2rem)] rounded-xl p-2 shadow-xl">
        {items.map(({href,icon:Icon,labelKey})=><DropdownMenuItem key={href} className={cn(itemClass,isNavActive(pathname,href)&&"bg-accent font-medium")} onClick={()=>{router.push(href);onNavigate?.()}}><Icon/>{t(labelKey)}</DropdownMenuItem>)}
        <DropdownMenuSeparator/><Languages/>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}

export function HeaderAccount({profile}:{profile:SidebarProfile}){
  const t=useT(), d=ownerLabels[useLocale()], router=useRouter();
  const {pending,run,labels}=useBrowserAccounts(profile.accounts);
  const first=profile.firstName.trim()||accountLabel(profile).split(" ")[0];
  const greeting=d.hello+", "+first;
  const popup="w-80 max-w-[calc(100vw-1.5rem)] rounded-xl p-2 shadow-xl";
  const accounts=<>
    <div className="flex items-center gap-3 rounded-lg bg-primary/5 px-2.5 py-3"><AccountIdentity account={profile} current/></div>
    <div className="max-h-[32svh] overflow-y-auto">
      {profile.accounts.others.map(account=><DropdownMenuItem key={account.ref} disabled={pending}
        onClick={()=>run("switch",account.ref)} className={itemClass}><AccountIdentity account={account}/></DropdownMenuItem>)}
    </div>
    <DropdownMenuItem className={itemClass} onClick={()=>router.push("/login?add=1")}><UserPlus/>{labels.add}</DropdownMenuItem>
    <DropdownMenuItem className={itemClass} onClick={()=>router.push("/account/browser")}><Users/>{labels.manage}</DropdownMenuItem>
  </>;
  return <div className="ml-1 flex shrink-0 items-center gap-0.5 border-l pl-1.5 sm:ml-2 sm:gap-1 sm:pl-3">
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" className={cn(triggerClass,"px-1.5")} data-testid="header-account" title={greeting} aria-label={greeting}/>}>
        <span aria-hidden="true" className="grid size-7 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{Array.from(first)[0]?.toLocaleUpperCase()}</span>
        <span className="hidden max-w-36 truncate sm:block">{greeting}</span>
        <ChevronsUpDown className="hidden size-3.5 text-muted-foreground sm:block"/>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className={popup}>
        <div className="flex gap-3 rounded-lg bg-primary/5 px-2.5 py-3"><AccountIdentity account={profile} current/></div>
        <DropdownMenuSeparator/>
        <DropdownMenuItem className={itemClass} onClick={()=>router.push("/account")}><UserRound/>{d.profile}</DropdownMenuItem>
        <DropdownMenuItem className={itemClass} onClick={()=>router.push("/account/sessions")}><Fingerprint/>{d.sessions}</DropdownMenuItem>
        <DropdownMenuItem className={itemClass} onClick={()=>router.push("/account/browser")}><Users/>{labels.manage}</DropdownMenuItem>
        <Languages/>
        {!!profile.accounts.others.length&&<><DropdownMenuSeparator/><DropdownMenuItem variant="destructive" className={itemClass} disabled={pending} onClick={()=>run("all")}><LogOut/>{labels.all}</DropdownMenuItem></>}
      </DropdownMenuContent>
    </DropdownMenu>
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" className={triggerClass} title={d.switch} aria-label={d.switch} data-testid="switch-account"/>}>
        <ArrowLeftRight className="size-4"/><span className="hidden xl:block">{d.switch}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className={popup}>{accounts}</DropdownMenuContent>
    </DropdownMenu>
    <button type="button" data-testid="header-logout" disabled={pending} className={cn(triggerClass,"hover:bg-destructive/5 hover:text-destructive")} onClick={()=>run("logout")} title={t("header.logout")} aria-label={t("header.logout")}>
      {pending?<Loader2 className="size-4 animate-spin"/>:<LogOut className="size-4"/>}<span className="hidden xl:block">{t("header.logout")}</span>
    </button>
  </div>;
}
