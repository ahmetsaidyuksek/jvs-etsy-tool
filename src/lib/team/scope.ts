import { z } from "zod";
import { effectivePermissions, missingPermissions, availablePermissions } from "./permissions";

const key = z.string().min(1).max(160);
export const overrideSchema = z.partialRecord(z.enum(availablePermissions), z.boolean());
export const rowSchema = z.strictObject({
  shopRecordId: key,
  roleId: key.nullable(),
  overrides: overrideSchema,
  expiresAt: z.iso.datetime().nullable(),
  roleVersion: z.iso.datetime().nullable(),
});
export const scopeSchema = z.array(rowSchema).min(1).max(500).refine(rows => new Set(rows.map(row => row.shopRecordId)).size === rows.length);

export type Scope = z.infer<typeof scopeSchema>;
export type Template = {id:string; name:string; permissions:string; updatedAt:string; fixed?:boolean; shopRecordId?:string};
export type Shop = {id:string; name:string; archived:boolean};

export function summarize(row: Scope[number], roles: Template[]) {
  const role = roles.find(role => role.id === row.roleId);
  const keys = effectivePermissions(role?.permissions ?? "[]", JSON.stringify(row.overrides));
  const missing = missingPermissions(keys);
  const expired = row.expiresAt !== null && Date.parse(row.expiresAt) <= Date.now();
  const stale = row.roleId !== null && (!role || role.updatedAt !== row.roleVersion ||
    (!role.fixed && role.shopRecordId !== row.shopRecordId) || (role.fixed && Object.keys(row.overrides).length>0));
  return {keys, missing, expired, valid: !expired && !stale && keys.length > 0 && keys.every(k=>availablePermissions.includes(k)) && !missing.length};
}

export function includeGroup(rows: Scope, shopIds: string[]): Scope {
  const existing = new Set(rows.map(row => row.shopRecordId));
  const added = [...new Set(shopIds)].filter(id => !existing.has(id));
  return [...rows, ...added.map(shopRecordId => ({
    shopRecordId, roleId:null, overrides:{}, expiresAt:null, roleVersion:null,
  }))];
}
