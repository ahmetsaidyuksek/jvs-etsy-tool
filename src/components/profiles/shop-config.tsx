import { ShopVariations } from "./shop-variations";
import { saveShopConfig } from "@/app/(dashboard)/profiles/shop-actions";
import { Button } from "@/components/ui/button";
import { getBusinessScope } from "@/lib/business-scope";
import { prisma } from "@/lib/db";
import type { EtsyOptions } from "@/lib/etsy/load-options";
import { WHEN_MADE, WHO_MADE } from "@/lib/listing-types";
import { ShopConfigForm } from "./shop-config-form";
import { amountRows, readShopOverrides, shopFields, type ShopField } from "@/lib/profiles/shop-config";
import type { ProfileDTO } from "@/lib/profiles/types";

const labels: Record<ShopField, string> = {
  titleTemplate: "Draft title • {sku}",
  description: "Description",
  tags: "Tags, comma separated",
  price: "Base price ($)",
  baseCostCents: "Base production cost ($)",
  buyerShippingCents: "Buyer shipping ($)",
  quantity: "Quantity",
  shippingProfileId: "Shipping profile",
  returnPolicyId: "Return policy",
  readinessStateId: "Processing profile",
  productionPartnerIds: "Production partner IDs, comma separated",
  whoMade: "Maker",
  whenMade: "Production date",
  taxonomyId: "Category ID",
};

export async function ShopConfig({ profile, options }: { profile: ProfileDTO; options: EtsyOptions }) {
  const { shopRecordId, shop } = await getBusinessScope();
  if (!shopRecordId || !shop) return <p className="mb-4 text-sm">Shared template · Select a shop to customize this profile.</p>;
  const config = await prisma.shopProfileConfig.findFirst({ where: { profileId: profile.id, shopRecordId } });
  const patch = readShopOverrides(config?.overrides ?? "{}");
  const rows = amountRows(profile.variationModel, profile.price, profile.baseCostCents);
  const choices: Partial<Record<ShopField, { value: string; label: string }[]>> = {
    shippingProfileId: options.shippingProfiles,
    returnPolicyId: options.returnPolicies,
    readinessStateId: options.readinessStates,
    whoMade: WHO_MADE.map(value => ({ value, label: value })),
    whenMade: WHEN_MADE.map(value => ({ value, label: value })),
  };
  const style = "w-full rounded-md border bg-background p-2 text-sm";
  return (
    <details className="mb-5 rounded-xl border bg-card p-4" open={!!config}>
      <summary className="cursor-pointer font-medium">Shop settings · {shop.name || shop.etsyShopId} ({Object.keys(patch).length} overrides)</summary>
      <p className="my-3 text-sm text-muted-foreground">Check fields to customize future drafts for this shop. Uncheck to inherit the shared template below. Variation prices and costs take precedence over base amounts.</p>
      <ShopVariations profileId={profile.id} expectedShop={shopRecordId}/>
      <ShopConfigForm key={shopRecordId + config?.updatedAt.getTime()} action={saveShopConfig.bind(null, profile.id, shopRecordId)} className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {shopFields.map(key => {
          const checked = Object.hasOwn(patch, key);
          const raw = checked ? patch[key] : profile[key];
          const money = ["price", "baseCostCents", "buyerShippingCents"].includes(key);
          const value = raw == null ? "" : money ? (Number(raw) / 100).toFixed(2)
            : Array.isArray(raw) ? raw.join(", ") : checked && (key === "tags" || key === "productionPartnerIds")
              ? JSON.parse(String(raw)).join(", ") : String(raw);
          const list = choices[key];
          return (
            <div key={key} className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input type="checkbox" name={"override-" + key} defaultChecked={checked} />{labels[key]}
              </label>
              {key === "description" ? (
                <textarea aria-label={labels[key]} className={style} name={key} rows={4} maxLength={13000} defaultValue={value} />
              ) : list?.length ? (
                <select aria-label={labels[key]} className={style} name={key} defaultValue={value}>
                  {!list.some(item => item.value === value) && <option value={value}>{value || "None"}</option>}
                  {list.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
                </select>
              ) : (
                <input aria-label={labels[key]} className={style} name={key} defaultValue={value} type={money || key === "quantity" || key === "taxonomyId" ? "number" : "text"} step={money ? "0.01" : "1"} min={0} />
              )}
              {key === "productionPartnerIds" && options.productionPartners.map(item => <p className="text-xs" key={item.value}>{item.label} · {item.value}</p>)}
            </div>
          );
        })}
        {rows.length > 0 && (
          <details className="col-span-full rounded-md border p-3" open={!!patch.amounts}>
            <summary className="cursor-pointer text-sm font-medium">Variation prices and costs ({Object.keys(patch.amounts ?? {}).length} overrides)</summary>
            <p className="my-2 text-xs text-muted-foreground">Leave amounts blank to inherit. Shared amounts appear as placeholders.</p>
            <div className="max-h-80 overflow-y-auto">
              {rows.map(row => {
                const amounts = patch.amounts?.[row.key];
                return (
                  <div key={row.key} className="grid grid-cols-3 items-center gap-2 border-t py-2 text-sm">
                    <span>{row.label}</span>
                    <label>Price ($)
                      <input type="number" step="0.01" min="0.20" max="50000" name={"price-" + row.key} className={style}
                        defaultValue={amounts?.priceCents == null ? "" : amounts.priceCents / 100}
                        placeholder={(row.priceCents / 100).toFixed(2)} />
                    </label>
                    <label>Cost ($)
                      <input type="number" step="0.01" min="0" max="100000" name={"cost-" + row.key} className={style}
                        defaultValue={amounts?.costCents == null ? "" : amounts.costCents / 100}
                        placeholder={row.costCents == null ? "" : (row.costCents / 100).toFixed(2)} />
                    </label>
                  </div>
                );
              })}
            </div>
          </details>
        )}
        <div className="col-span-full"><Button type="submit">Save shop settings</Button></div>
      </ShopConfigForm>
      <h2 className="mt-5 border-t pt-3 font-medium">Shared template · all shops</h2>
    </details>
  );
}
