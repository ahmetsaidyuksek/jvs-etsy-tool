import type {Scope,Template} from "@/lib/team/scope";
import {labels} from "@/lib/team/labels";
import {teamUI} from "@/lib/i18n/dictionaries/team-ui";

type Props={
  rows:Scope;
  shops:{id:string;name:string|null;etsyShopId:string}[];
  templates:Template[];
  locale:keyof typeof labels;
};

// The acceptance card receives a compact scope; MFA and validation happen
// before this component is rendered and again inside the response action.
export function InvitationSummary({rows,shops,templates,locale}:Props){
  const d=labels[locale];
  const byShop=new Map(shops.map(shop=>[shop.id,shop.name || "#"+shop.etsyShopId]));
  const byRole=new Map(templates.map(role=>[role.id,role]));
  const end=new Intl.DateTimeFormat(locale,{timeZone:"UTC",dateStyle:"medium",timeStyle:"short"});
  return <ul className="max-h-[45svh] divide-y overflow-y-auto rounded-xl border">
    {rows.map(row=>{
      const role=row.roleId ? byRole.get(row.roleId) : null;
      const custom=!!Object.keys(row.overrides).length;
      return <li key={row.shopRecordId} className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0 space-y-1">
          <h3 className="break-all font-medium">{byShop.get(row.shopRecordId)}</h3>
          <p className="text-xs text-muted-foreground">{row.expiresAt ? end.format(new Date(row.expiresAt))+" UTC" : d.permanent}</p>
        </div>
        <div className="min-w-0 max-w-[50%] space-y-1 text-right">
          <span className="inline-block break-words rounded-md bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">{role?.name??d.custom}</span>
          {custom && role && <p className="text-xs text-muted-foreground">{teamUI[locale].roleExceptions}</p>}
        </div>
      </li>;
    })}
  </ul>;
}
