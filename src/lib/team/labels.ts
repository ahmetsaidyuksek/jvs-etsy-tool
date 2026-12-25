import { team as en } from "@/lib/i18n/dictionaries/team-en";
import { team as tr } from "@/lib/i18n/dictionaries/team-tr";
import { team as de } from "@/lib/i18n/dictionaries/team-de";
import type { Permission } from "./permissions";

export const labels = {en,tr,de};
export type Labels = typeof en;
export function label(d:Labels,key:string) {
  return Object.hasOwn(d,key) ? d[key as keyof Labels] : key;
}
export function permissionName(d:Labels,key:Permission) {
  if(key==="sync.preview")return d.sync+" · "+d.previewSync;
  if(key==="profiles.generate")return d.profiles+" · "+d.generateListing;
  const [section,action] = key.split(".");
  return label(d,section)+" · "+label(d,action);
}
