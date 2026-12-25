"use client";
import { useRouter } from "@/lib/ux/router";
import { Check, ChevronUp, Globe, LogOut, UserRound, Loader2, UserPlus, Users } from "lucide-react";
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
export function AccountMenu({profile,items,pathname,onNavigate,desktop}:{profile:SidebarProfile;items:NavItem[];pathname:string;onNavigate?:()=>void;desktop:boolean}){
  const t=useT(),locale=useLocale(),router=useRouter();
  const {pending,run,labels}=useBrowserAccounts(profile.accounts);
  const name=accountLabel(profile);
  const active=pathname==="/account"||items.some(i=>isNavActive(pathname,i.href));
  const go=(href:string)=>{router.push(href);onNavigate?.();};
  const settings=items.find(item=>item.href==="/settings"||item.href==="/settings/shops");
  const otherItems=items.filter(item=>item!==settings);
  const menuMode=desktop?"desktop":"mobile";
  const renderItem=(item:NavItem)=>{const Icon=item.icon;return <DropdownMenuItem key={item.href} className={cn("py-2 px-2 gap-2 cursor-pointer transition-colors",isNavActive(pathname,item.href)&&"bg-accent font-medium")} onClick={()=>go(item.href)}><Icon/>{t(item.labelKey)}</DropdownMenuItem>;};
  return <div data-slot="account-menu-footer" className={cn("shrink-0 border-t border-sidebar-border bg-sidebar p-3",desktop&&"sb-collapsed:px-2")}>
    <DropdownMenu>
      <DropdownMenuTrigger render={<button type="button" title={name} aria-label={t("authAccount.openMenu")} data-testid="sidebar-account" data-slot="account-trigger" data-account-trigger={menuMode} className={cn(
        "group flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2 py-2 text-sm outline-none transition-[background-color,box-shadow,border-color,transform] duration-200 motion-reduce:transition-none hover:border-sidebar-border hover:bg-sidebar-accent/70 hover:shadow-sm active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-sidebar-ring data-popup-open:border-sidebar-border data-popup-open:bg-sidebar-accent",
        active&&"bg-sidebar-accent/50",desktop&&"sb-collapsed:justify-center sb-collapsed:px-0"
      )}/>}>
        <ProfileAvatar profile={profile} className="size-9 rounded-lg"/>
        <span className={cn("min-w-0 flex-1 text-left",desktop&&"sb-collapsed:sr-only")}><span className="block truncate font-semibold leading-5">{name}</span><span className="block truncate text-[11px] text-muted-foreground">{profile.email}</span></span>
        <ChevronUp className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-data-popup-open:rotate-180 motion-reduce:transition-none",desktop&&"sb-collapsed:hidden")}/>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" sideOffset={4} data-account-menu={menuMode} className="w-72 max-w-[calc(100vw-1.5rem)] rounded-xl p-1.5 shadow-xl duration-200 motion-reduce:animate-none">
        <div className="flex items-center gap-3 rounded-lg bg-primary/5 px-2 py-2.5"><AccountIdentity account={profile} current/></div>
        <div className="max-h-[30svh] overflow-y-auto">
          {profile.accounts.others.map(account=><DropdownMenuItem key={account.ref} disabled={pending}
            onClick={()=>run("switch",account.ref)} className="cursor-pointer gap-3 py-2">
            <AccountIdentity account={account}/>
          </DropdownMenuItem>)}
        </div>
        <DropdownMenuItem className="cursor-pointer py-2" onClick={()=>go("/login?add=1")}><UserPlus/>{labels.add}</DropdownMenuItem>
        <DropdownMenuItem className="cursor-pointer py-2" onClick={()=>go("/account/browser")}><Users/>{labels.manage}</DropdownMenuItem>
        <DropdownMenuSeparator/>
        {otherItems.map(renderItem)}
        <DropdownMenuSub><DropdownMenuSubTrigger className="py-2 px-2 gap-2 cursor-pointer"><Globe/>{t("header.language")}<span className="ml-auto text-xs text-muted-foreground">{locale.toUpperCase()}</span></DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-40 rounded-lg p-1.5 shadow-lg motion-reduce:animate-none">
            {(["en","tr"] as const).map(lang=><DropdownMenuItem key={lang} className="px-2 py-2 cursor-pointer" onClick={()=>{if(locale!==lang)changeLocale(lang);}}>{lang==="en"?"English":"Türkçe"}{locale===lang&&<Check className="ml-auto size-4 text-primary"/>}</DropdownMenuItem>)}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator/>
        <DropdownMenuItem className={cn("py-2 px-2 gap-2 cursor-pointer transition-colors",pathname==="/account"&&"bg-accent font-medium")} onClick={()=>go("/account")}><UserRound/>{t("authAccount.menuAccount")}</DropdownMenuItem>
        {settings&&renderItem(settings)}
        <DropdownMenuSeparator/>
        <DropdownMenuItem variant="destructive" className="py-2 px-2 gap-2 cursor-pointer" disabled={pending} onClick={()=>run("logout")} data-testid="sidebar-logout">{pending?<Loader2 className="animate-spin"/>:<LogOut/>}{t("header.logout")}</DropdownMenuItem>
        {!!profile.accounts.others.length&&<DropdownMenuItem variant="destructive" className="cursor-pointer py-2" disabled={pending} onClick={()=>run("all")}><LogOut/>{labels.all}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
