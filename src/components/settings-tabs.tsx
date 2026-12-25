import {HardDrive, Store, UserRound} from "lucide-react";
import Link from "@/components/ui/navigation-link";
import {getT} from "@/lib/i18n/server";
import {cn} from "@/lib/utils";

type Tab = "account" | "drive" | "shops";

export async function SettingsTabs({active, owner}:{active:Tab; owner:boolean}) {
  const {t}=await getT();
  const tabs=[
    {id:"account", href:"/account", label:t("authAccount.menuAccount"), icon:UserRound},
    ...(owner?[{id:"drive", href:"/account?drive=1", label:t("inbox.status.drive"), icon:HardDrive}]:[]),
    {id:"shops", href:"/shops?view=manage", label:t("shops.tab"), icon:Store},
  ];
  return <header className="space-y-4">
    <h1 className="text-2xl font-semibold tracking-tight">{t("nav.items.settings")}</h1>
    <nav aria-label={t("nav.items.settings")} data-testid="settings-tabs" className="flex border-b">
      {tabs.map(({id,href,label,icon:Icon})=><Link key={id} href={href} prefetch={false}
        aria-current={id===active?"page":undefined}
        className={cn("flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1.5 border-b-2 px-1 text-sm font-medium transition-colors sm:flex-none sm:gap-2 sm:px-5",
          id===active?"border-primary text-primary":"border-transparent text-muted-foreground hover:border-muted-foreground/40 hover:text-foreground")}>
        <Icon aria-hidden className="hidden size-4 min-[375px]:block"/>{label}
      </Link>)}
    </nav>
  </header>;
}
