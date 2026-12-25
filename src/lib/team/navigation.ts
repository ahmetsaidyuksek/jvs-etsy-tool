import type {Permission} from "./permissions";

// One route allowlist for desktop, mobile, shortcuts and server navigation.
// Detail routes that still depend on owner-only services never inherit access.
export function sharedRoutes(keys:readonly Permission[],admin:boolean){
  const has=(key:Permission)=>keys.includes(key);
  const paths=["/"];
  if(has("listings.view"))paths.push("/listings");
  if(has("profiles.generate"))paths.push("/new-product");
  if(keys.some(k=>k.startsWith("sales.")))paths.push("/sales");
  if(has("sections.view"))paths.push("/sections");
  if(has("designs.view"))paths.push("/designs");
  if(has("profiles.use") || has("profiles.create"))paths.push("/profiles");
  if(has("mockups.view"))paths.push("/mockup-templates");
  if(has("resources.use"))paths.push("/catalog");
  if(has("settings.view"))paths.push("/settings");
  if(has("activity.shop") || has("activity.own"))paths.push("/activity");
  if(has("trash.restore"))paths.push("/trash");
  if(admin)paths.push("/team","/team/online");
  return paths;
}
