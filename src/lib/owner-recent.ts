import { createHash } from "node:crypto";

export const RECENT_SHOPS = "jvs_recent_shops";
function digest(...parts:string[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0,24);
}
export function ownerKey(accountId:string, workspaceId:string) {
  return digest("owner",accountId,workspaceId);
}
// Only a display hint. Match against the user's current authorized shops.
export function recentShops(raw?:string) {
  const entries=(raw??"").split(".").filter(item=>/^[0-9a-f]{48}$/.test(item)).slice(0,48);
  const pairs=new Set(entries);
  return {
    matches:(key:string,id:string)=>pairs.has(key+digest(key,id)),
    record:(key:string,id:string)=>[key+digest(key,id),...entries.filter(item=>!item.startsWith(key))].slice(0,48).join("."),
  };
}
