import "server-only";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import type { Prisma } from "@/generated/prisma/client";
import { shopsForRequest, invalidateRequestShops, type AuthSession } from "@/lib/auth/store";
import { requiresMfa, requiresEmailVerification } from "@/lib/auth/email-policy";
import { OWNER_WORKSPACE_ID, WorkspaceShopError } from "@/lib/workspace";
import type { EtsyTokens, EtsyTokenStore } from "@/lib/etsy/client";
import { isShopId } from "@/lib/etsy/workspace-shop";

type Principal = Pick<AuthSession, "accountId" | "workspaceId" | "tokenHash" | "version">;
export class ShopAccessError extends Error {
  constructor(public readonly code: "forbidden" | "unavailable" | "alreadyConnected" | "invalidIdentity" | "connectionChanged") {
    super(code);
    this.name = "ShopAccessError";
  }
}
const publicFields = {
  id: true, etsyShopId: true, name: true, source: true, archivedAt: true, createdAt: true, updatedAt: true,
} as const;
type Db = Prisma.TransactionClient;
export async function authorizeShopSession(db: Db, principal: Principal) {
  const { accountId, workspaceId, version, tokenHash } = principal;
  if ((workspaceId === OWNER_WORKSPACE_ID) !== (accountId === OWNER_WORKSPACE_ID)) throw new ShopAccessError("forbidden");
  const row = await db.authSession.findFirst({
    where: {
      tokenHash, accountId, workspaceId, accountVersion: version, expiresAt: { gt: new Date() },
      ...(requiresMfa() ? { mfaVerifiedAt:{not:null} } : {}),
      account: {
        sessionVersion: version,
        memberships: { some: { workspaceId, role: "owner", suspendedAt:null } },
        ...(requiresEmailVerification() ? { emailVerifiedAt: { not: null } } : {}),
      },
    },
    select: { accountId: true },
  });
  if (!row) throw new ShopAccessError("forbidden");
}

export async function listWorkspaceShops(principal: Principal, fresh = false) {
  const snapshot = !fresh && shopsForRequest(principal);
  if (snapshot) return snapshot;
  return prisma.$transaction(async tx => {
    await authorizeShopSession(tx, principal);
    return tx.authWorkspaceShop.findMany({
      where: { workspaceId: principal.workspaceId },
      select: publicFields, orderBy: [{ archivedAt: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    });
  });
}

type VerifiedIdentity = { etsyShopId: string; etsyUserId: string; name: string; tokens: EtsyTokens; scopes: string };
function validTokens(tokens: EtsyTokens) {
  return !!tokens.accessToken && !!tokens.refreshToken && Number.isFinite(tokens.expiresAt.valueOf());
}
// Bind encrypted credentials to their exact workspace, shop and purpose, including on refresh.
const seal = (workspace: string, shop: string, purpose: "access" | "refresh", token: string) =>
  encrypt(JSON.stringify({ workspace, shop, purpose, token }));
function open(workspace: string, shop: string, purpose: "access" | "refresh", ciphertext: string): string {
  const data = JSON.parse(decrypt(ciphertext)) as { workspace?: unknown; shop?: unknown; purpose?: unknown; token?: unknown };
  if (data.workspace !== workspace || data.shop !== shop || data.purpose !== purpose || typeof data.token !== "string") {
    throw new ShopAccessError("connectionChanged");
  }
  return data.token;
}

/** Server-only OAuth completion primitive. Identity must originate from verified Etsy getMe/getShop,
 * never from client-submitted shop IDs. No new web route or legacy business access yet. */
export async function storeVerifiedShop(principal: Principal, identity: VerifiedIdentity) {
  invalidateRequestShops(principal);
  if (!isShopId(identity.etsyShopId) || !isShopId(identity.etsyUserId) || !identity.name.trim() || !validTokens(identity.tokens)) {
    throw new ShopAccessError("invalidIdentity");
  }
  return prisma.$transaction(async tx => {
    await authorizeShopSession(tx, principal);
    const existing = await tx.authWorkspaceShop.findUnique({ where: { etsyShopId: identity.etsyShopId } });
    if (existing && (existing.workspaceId !== principal.workspaceId || existing.source !== "managed")) {
      throw new ShopAccessError("alreadyConnected");
    }
    const id = existing?.id ?? randomUUID();
    const metadata = { name: identity.name.trim().slice(0, 200), etsyUserId: identity.etsyUserId, archivedAt: null };
    const shop = existing
      ? await tx.authWorkspaceShop.update({ where: { workspaceId_id: { workspaceId: principal.workspaceId, id } }, data: metadata, select: publicFields })
      : await tx.authWorkspaceShop.create({ data: { id, workspaceId: principal.workspaceId, etsyShopId: identity.etsyShopId, source: "managed", ...metadata }, select: publicFields });
    const data = {
      accessToken: seal(principal.workspaceId, id, "access", identity.tokens.accessToken),
      refreshToken: seal(principal.workspaceId, id, "refresh", identity.tokens.refreshToken),
      expiresAt: identity.tokens.expiresAt, scopes: identity.scopes,
    };
    await tx.authWorkspaceShopCredential.upsert({ where: { shopRecordId: id }, create: { shopRecordId: id, ...data }, update: data });
    return shop;
  });
}

/** Remove authorization only; the stable shop record remains for future reconnect/history. */
export async function archiveWorkspaceShop(principal: Principal, shopRecordId: string) {
  invalidateRequestShops(principal);
  return prisma.$transaction(async tx => {
    await authorizeShopSession(tx, principal);
    const shop = await tx.authWorkspaceShop.findUnique({ where: { workspaceId_id: { workspaceId: principal.workspaceId, id: shopRecordId } } });
    if (!shop || shop.source !== "managed") throw new ShopAccessError("unavailable");
    await tx.authWorkspaceShopCredential.deleteMany({ where: { shopRecordId, shop: { workspaceId: principal.workspaceId } } });
    return tx.authWorkspaceShop.update({
      where: { workspaceId_id: { workspaceId: principal.workspaceId, id: shopRecordId } },
      data: { archivedAt: shop.archivedAt ?? new Date() }, select: publicFields,
    });
  });
}

/** Token stores never fall back to the default/legacy connection. Refresh is compare-and-swap. */
export function makeManagedShopTokenStore(principal: Principal, shopRecordId: string): EtsyTokenStore {
  return tokenStore(principal.workspaceId, shopRecordId, tx => authorizeShopSession(tx, principal));
}

export async function jobTokenStore() {
  const { getBusinessScope } = await import("@/lib/business-scope");
  const scope = await getBusinessScope();
  if (!scope.system || scope.shop?.source !== "managed") throw new ShopAccessError("forbidden");
  return tokenStore(scope.workspaceId, scope.shop.id, async () => {});
}

// Entered only from withAssigned. No owner session or job identity is used.
// Recheck outside the token transaction so a second SQLite connection never
// contends with an open write transaction.
export async function assignedTokenStore() {
  const { getBusinessScope } = await import("@/lib/business-scope");
  const scope = await getBusinessScope();
  const { delegated, shop } = scope;
  if (!delegated || scope.session || scope.system || !shop || shop.source !== "managed" ||
      scope.shopRecordId !== shop.id || !delegated.keys.includes(delegated.permission)) {
    throw new ShopAccessError("forbidden");
  }
  const store = tokenStore(scope.workspaceId, shop.id, async () => {});
  async function verify() {
    if (await getBusinessScope() !== scope) throw new ShopAccessError("forbidden");
    await delegated!.recheck();
  }
  return {
    async load() { await verify(); return store.load(); },
    async save(tokens: EtsyTokens) { await verify(); return store.save(tokens); },
  };
}

function tokenStore(workspaceId: string, shopRecordId: string, authorize: (tx: Db) => Promise<void>): EtsyTokenStore {
  let loaded: string | null = null;
  return {
    async load() {
      return prisma.$transaction(async tx => {
        await authorize(tx);
        const row = await tx.authWorkspaceShopCredential.findFirst({ where: {
          shopRecordId, shop: { workspaceId, source: "managed", archivedAt: null },
        } });
        if (!row) throw new ShopAccessError("unavailable");
        const accessToken = open(workspaceId, shopRecordId, "access", row.accessToken);
        const refreshToken = open(workspaceId, shopRecordId, "refresh", row.refreshToken);
        loaded = row.refreshToken;
        return { accessToken, refreshToken, expiresAt: row.expiresAt };
      });
    },
    async save(tokens) {
      if (!loaded || !validTokens(tokens)) throw new ShopAccessError("connectionChanged");
      const old = loaded;
      const refreshToken = seal(workspaceId, shopRecordId, "refresh", tokens.refreshToken);
      await prisma.$transaction(async tx => {
        await authorize(tx);
        const result = await tx.authWorkspaceShopCredential.updateMany({
          where: { shopRecordId, refreshToken: old, shop: { workspaceId, source: "managed", archivedAt: null } },
          data: { accessToken: seal(workspaceId, shopRecordId, "access", tokens.accessToken), refreshToken, expiresAt: tokens.expiresAt },
        });
        if (result.count !== 1) throw new ShopAccessError("connectionChanged");
      });
      loaded = refreshToken;
    },
  };
}

// Transitional owner bridge. Legacy tokens remain in the protected legacy table;
// managed stores cannot claim that identity and the old owner never reads managed credentials.
export async function syncLegacyShopRecord(db: Db, shopId: string, shopName: string | null, userId: string | null, archived: boolean) {
  const existing = await db.authWorkspaceShop.findUnique({ where: { etsyShopId: shopId } });
  if (existing && (existing.workspaceId !== OWNER_WORKSPACE_ID || existing.source !== "legacy")) {
    throw new WorkspaceShopError("shopMismatch");
  }
  const now = new Date();
  if (existing) {
    await db.authWorkspaceShop.update({
      where: { workspaceId_id: { workspaceId: OWNER_WORKSPACE_ID, id: existing.id } },
      data: { name: shopName ?? existing.name, etsyUserId: userId ?? existing.etsyUserId, archivedAt: archived ? existing.archivedAt ?? now : null },
    });
  } else {
    await db.authWorkspaceShop.create({ data: { id: "legacy:" + shopId, workspaceId: OWNER_WORKSPACE_ID, etsyShopId: shopId, name: shopName, etsyUserId: userId, source: "legacy", archivedAt: archived ? now : null } });
  }
}
