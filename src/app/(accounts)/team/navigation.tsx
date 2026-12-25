import Link from "next/link";
import {Activity,ChevronRight,Mail,Radio,ShieldCheck,Users} from "lucide-react";
import {teamUI} from "@/lib/i18n/dictionaries/team-ui";
import {labels} from "@/lib/team/labels";
import {cn} from "@/lib/utils";

const views = {members:Users,invitations:Mail,roles:ShieldCheck,online:Radio};
type View=keyof typeof views;
export type TeamView=View|"activity";
export function teamHref(view:TeamView,manage:string|null){
  const params=new URLSearchParams();
  if(manage)params.set("manage",manage);
  if(view!=="members" && view!=="online")params.set("tab",view);
  const path=view==="online" ? "/team/online" : "/team";
  return path+(params.size?"?"+params.toString():"");
}

export function TeamHeader({locale,manage,name,active}:{
  locale:keyof typeof labels;manage:string|null;name:string;active:TeamView;
}){
  const d=labels[locale],t=teamUI[locale];
  return <header className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 space-y-1">
        <div className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">{manage?t.manageShop:t.workspace}</Link>
          <ChevronRight className="size-3.5 shrink-0" aria-hidden/>
          <span className="truncate">{name}</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight">{d.title}</h1>
      </div>
      <Link aria-current={active==="activity"?"page":undefined} href={teamHref("activity",manage)}
        className="inline-flex h-9 items-center gap-2 rounded-lg px-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground">
        <Activity className="size-4"/>{d.activity}
      </Link>
    </div>
    <nav aria-label={d.title} className="grid grid-cols-2 gap-1 border-b sm:flex sm:gap-4">
      {(Object.keys(views) as View[]).map(view=>{
        const Icon=views[view];
        return <Link key={view} prefetch={false} href={teamHref(view,manage)} aria-current={view===active?"page":undefined}
          className={cn("flex min-h-11 items-center justify-center gap-2 border-b-2 px-2 font-medium transition-colors focus-visible:ring-2",
            active===view ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
          <Icon className="size-4 shrink-0"/>{view==="online"?t.online:d[view]}
        </Link>;
      })}
    </nav>
  </header>;
}
