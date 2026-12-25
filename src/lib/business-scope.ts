import "server-only";
import type { Grants } from "./resource-scope";
import type { Permission } from "./team/permissions";
import type { Access } from "./team/access";
async function grantsFor(workspaceId:string,id:string) {
  const { platformPrisma } = await import("./db");
  const {shopGrants} = await import("./resource-scope");
  return shopGrants(platformPrisma,workspaceId,id);
}
import { AsyncLocalStorage } from "node:async_hooks";
import { headers } from "next/headers";
import type { AuthSession } from "@/lib/auth/store";
import { OWNER_WORKSPACE_ID } from "./workspace";

export type BusinessShop = { id: string; source: string; etsyShopId: string; name: string | null };
export type BusinessScope = {
  workspaceId: string;
  accountId: string;
  session: AuthSession | null;
  system: boolean;
  shopRecordId: string | null;
  shop: BusinessShop | null;
  allShops: boolean;
  activeIds: string[];
  grants?: Grants;
  delegated?: {permission:Permission;keys:Permission[];recheck:()=>Promise<void>};
};

const jobs = new AsyncLocalStorage<BusinessScope>();

// Assigned work always keeps the acting account and never receives an owner
// session. Only the verified shop is injected into existing business services.
export async function readAssigned<T>(session:AuthSession,id:string,permission:Permission,read:(access:Access)=>Promise<T>):Promise<T>{
  const {authorizeDelegation}=await import("./team/delegate");
  const {scope,access}=await authorizeDelegation(session,id,permission,true);
  return jobs.run(scope,async()=>await read(access));
}
export async function withAssigned<T>(session:AuthSession,id:string,permission:Permission,work:(access:Access)=>Promise<T>):Promise<T>{
  const { authorizeDelegation, recordDelegation }=await import("./team/delegate");
  const {scope,access}=await authorizeDelegation(session,id,permission);
  let result:T;
  try {
    result=await jobs.run(scope,async()=>await work(access));
  } catch(error){
    await recordDelegation(session,access,permission,"failed");
    throw error;
  }
  await recordDelegation(session,access,permission,"ok");
  return result;
}

// Explicit injection for node:test fixtures only, never an unauthenticated request fallback.
export function runWithTestScope<T>(scope: BusinessScope, work: () => T): T {
  if (!process.env.NODE_TEST_CONTEXT || process.env.VERCEL || process.env.VERCEL_ENV ||
      !/^file:.*\/etsy-scratch-[^/]+\/scratch\.db$/.test(process.env.DATABASE_URL ?? "")) {
    throw new Error("Isolated SQLite test database required");
  }
  return jobs.run(scope, work);
}
// Next's request headers object is request-local, including server actions and route handlers.
const requests = new WeakMap<object, Promise<BusinessScope>>();

async function resolveRequest(): Promise<BusinessScope> {
  const { requireAccountSession } = await import("./auth");
  const { currentShopState, assertMutationScope, ALL_SHOPS } = await import("./etsy/shop-view");
  const session = await requireAccountSession();
  const { shops, view } = await currentShopState(session);
  await assertMutationScope(session, view);
  // Shared pages use only the explicit readAssigned/withAssigned services.
  // Never fall through to personal workspace readers or owner mutations.
  if(view.shared || view.lostShared)throw Error("Owner workspace required");
  const active = shops.filter(s => !s.archivedAt && (s.source === "managed" || (s.source === "legacy" && session.legacyAccess)));
  const shop = active.find(s => s.id === view.selectedId) ?? null;
  return {
    workspaceId: session.workspaceId, accountId: session.accountId, session, system: false,
    shopRecordId: shop?.id ?? null, shop, allShops: view.selectedId === ALL_SHOPS,
    grants: shop ? await grantsFor(session.workspaceId,shop.id) : {},
    activeIds: active.map(s => s.id),
  };
}

// Account Drive belongs to the signed-in owner, never to the shop displayed
// in the sidebar. Keep delegated and background calls out of this boundary.
export async function withAccountDrive<T>(work: (session: AuthSession) => Promise<T>): Promise<T> {
  const { requireAccountSession } = await import("./auth");
  const { currentShopState, assertMutationScope } = await import("./etsy/shop-view");
  const session = await requireAccountSession();
  if (jobs.getStore() || session.role !== "owner") throw Error("Workspace owner required");
  const { view } = await currentShopState(session);
  await assertMutationScope(session, view);
  return jobs.run({
    workspaceId: session.workspaceId, accountId: session.accountId, session, system: false,
    shopRecordId: null, shop: null, allShops: false, activeIds: [], grants: {},
  }, () => work(session));
}

export async function getBusinessScope(): Promise<BusinessScope> {
  const job = jobs.getStore();
  if (job) return job;
  const key = await headers();
  let pending = requests.get(key);
  if (!pending) {
    pending = resolveRequest();
    requests.set(key, pending);
  }
  return pending;
}

// Internal only. Resolve every scheduled job against the current registry, never a cookie.
export async function withJobScope<T>(workspaceId: string, shopRecordId: string | null, work: () => Promise<T>) {
  const { platformPrisma } = await import("./db");
  const member = await platformPrisma.authMembership.findFirst({
    where: { workspaceId, role: "owner" }, select: { accountId: true }, orderBy: { createdAt: "asc" },
  });
  if (!member || (workspaceId === OWNER_WORKSPACE_ID) !== (member.accountId === OWNER_WORKSPACE_ID)) {
    throw new Error("Missing workspace owner");
  }
  const shop = shopRecordId ? await platformPrisma.authWorkspaceShop.findFirst({
    where: { workspaceId, id: shopRecordId, archivedAt: null },
    select: { id: true, source: true, etsyShopId: true, name: true },
  }) : null;
  if (shopRecordId && (!shop || (shop.source !== "managed" && !(shop.source === "legacy" && workspaceId === OWNER_WORKSPACE_ID)))) {
    throw new Error("Inactive job target");
  }
  return jobs.run({
    workspaceId, accountId: member.accountId, session: null, system: true, shopRecordId, shop,
    grants: shop ? await grantsFor(workspaceId,shop.id) : {},
    allShops: false, activeIds: shop ? [shop.id] : [],
  }, work);
}
