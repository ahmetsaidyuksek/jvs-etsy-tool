/** Names are stored independently; old full names remain readable during migration. */
export type PersonNames={firstName:string;lastName:string};
export function cleanName(value:unknown):string {
  return typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g,"").trim().replace(/\s+/g," ").slice(0,80):"";
}
export function splitDisplayName(value:string|null|undefined):PersonNames {
  const parts=(value??"").trim().split(/\s+/).filter(Boolean);
  return parts.length>1?{firstName:parts.slice(0,-1).join(" "),lastName:parts.at(-1)!}:{firstName:parts[0]??"",lastName:""};
}
export function personNames(first:unknown,last:unknown):PersonNames|null{
  const firstName=cleanName(first),lastName=cleanName(last);
  return firstName&&lastName&&typeof first==="string"&&typeof last==="string"&&first.trim().length<=80&&last.trim().length<=80?{firstName,lastName}:null;
}
export function fullName(names:PersonNames):string {return [names.firstName,names.lastName].filter(Boolean).join(" ");}
export function profileNames(profile:{firstName?:string|null;lastName?:string|null;displayName?:string|null}):PersonNames {
  if(profile.firstName!==null&&profile.firstName!==undefined)return {firstName:profile.firstName,lastName:profile.lastName??""};
  return splitDisplayName(profile.displayName);
}
export function accountLabel(profile:{firstName?:string|null;lastName?:string|null;displayName?:string|null;email:string}) {
  return fullName(profileNames(profile))||profile.email.split("@")[0]||profile.email;
}
export function initials(profile:{firstName?:string|null;lastName?:string|null;displayName?:string|null;email:string}) {
  const {firstName,lastName}=profileNames(profile);
  return ([firstName,lastName].filter(Boolean).map(n=>Array.from(n)[0]).join("")||Array.from(profile.email)[0]||"?").toLocaleUpperCase();
}
