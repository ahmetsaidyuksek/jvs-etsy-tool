import "server-only";
import { ETSY_WRITES_ENABLED } from "./write-guard";
import { prisma } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/crypto";
import {
  EtsyNotConnectedError,
  RealEtsyApi,
  type EtsyApi,
  type EtsyTokens,
  type EtsyTokenStore,
} from "./client";

export { EtsyApiError, EtsyNotConnectedError, buildApiKeyHeader } from "./client";
export type { ActiveSearchQuery } from "./client";
export type { EtsyApi } from "./client";

import { boundShopId, claimWorkspaceShop, CONNECTION_ID, isShopId } from "./workspace-shop";
import { WorkspaceShopError } from "@/lib/workspace";
import { getBusinessScope } from "@/lib/business-scope";
import { jobTokenStore, makeManagedShopTokenStore, ShopAccessError, syncLegacyShopRecord } from "./shop-registry";
export { CONNECTION_ID } from "./workspace-shop";
export { WorkspaceShopError } from "@/lib/workspace";
export const ETSY_SCOPES = [
  "listings_r", ...(ETSY_WRITES_ENABLED ? ["listings_w", "listings_d"] : []),
  "shops_r", "transactions_r", "profile_r",
];

export type ConnectionStatus = {
  connected: boolean;
  shopName: string | null;
  shopId: string | null;
  expiresAt: Date | null;
  boundShopId: string | null;
};

export async function getConnectionStatus(): Promise<ConnectionStatus> {
  const { shop, workspaceId, allShops } = await getBusinessScope();
  if (allShops || !shop) return { connected: false, shopName: null, shopId: null, boundShopId: null, expiresAt: null };
  if (shop.source === "managed") {
    const row = await prisma.authWorkspaceShop.findFirst({
      where: { id: shop.id, workspaceId, archivedAt: null, source: "managed", etsyShopId: shop.etsyShopId },
      select: { credential: { select: { expiresAt: true } } },
    });
    if (!row) throw new ShopAccessError("unavailable");
    return { connected: !!row.credential, shopName: shop.name, shopId: shop.etsyShopId,
      boundShopId: shop.etsyShopId, expiresAt: row.credential?.expiresAt ?? null };
  }
  const status = await getLegacyConnectionStatus();
  if (status.boundShopId !== shop.etsyShopId || (status.connected && status.shopId !== shop.etsyShopId)) throw new ShopAccessError("connectionChanged");
  return status;
}

export async function getLegacyConnectionStatus(): Promise<ConnectionStatus> {
  const conn = await prisma.etsyConnection.findUnique({ where: { id: CONNECTION_ID }, select: { shopName: true, shopId: true, expiresAt: true } });
  return {
    connected: Boolean(conn),
    shopName: conn?.shopName ?? null,
    shopId: conn?.shopId ?? null,
    expiresAt: conn?.expiresAt ?? null,
    boundShopId: (await boundShopId().catch(() => null)) ?? conn?.shopId ?? null,
  };
}

/** Token'lari sifreleyerek EtsyConnection'a yazar (tek satir). */
export async function saveConnection(args: {
  tokens: EtsyTokens;
  shopId: string | null;
  shopName: string | null;
  userId: string | null;
  scopes?: string;
}): Promise<void> {
  const data = {
    shopId: args.shopId,
    shopName: args.shopName,
    userId: args.userId,
    accessToken: encrypt(args.tokens.accessToken),
    refreshToken: encrypt(args.tokens.refreshToken),
    expiresAt: args.tokens.expiresAt,
    scopes: args.scopes ?? ETSY_SCOPES.join(" "),
  };
  if (!(await getBusinessScope()).session?.legacyAccess) throw new ShopAccessError("forbidden");
  await prisma.$transaction(async (tx) => {
    const shopId = await claimWorkspaceShop(tx, args.shopId);
    await syncLegacyShopRecord(tx, shopId, args.shopName, args.userId, false);
    await tx.etsyConnection.upsert({ where: { id: CONNECTION_ID }, create: { id: CONNECTION_ID, ...data }, update: data });
  });
}

export async function deleteConnection(expectedShopId?: string): Promise<void> {
  if (!(await getBusinessScope()).session?.legacyAccess) throw new ShopAccessError("forbidden");
  await prisma.$transaction(async (tx) => {
    const conn = await tx.etsyConnection.findUnique({ where: { id: CONNECTION_ID }, select: { shopId: true, shopName: true, userId: true } });
    if (expectedShopId && conn?.shopId !== expectedShopId) throw new WorkspaceShopError("connectionChanged");
    if (conn?.shopId) {
      await claimWorkspaceShop(tx, conn.shopId);
      await syncLegacyShopRecord(tx, conn.shopId, conn.shopName, conn.userId, true);
    }
    await tx.etsyConnection.deleteMany({ where: { id: CONNECTION_ID } });
  });
}

// Token refresh is scoped to the shop and to the exact refresh token loaded.
// A stale client must not overwrite a newly connected account or resurrect a deleted one.
export function makeDbTokenStore(shopId: string, userId: string | null): EtsyTokenStore {
  let loadedRefreshToken: string | null = null;
  return {
    async load() {
      const conn = await prisma.etsyConnection.findUnique({ where: { id: CONNECTION_ID } });
      if (!conn) throw new EtsyNotConnectedError();
      if (conn.shopId !== shopId || conn.userId !== userId || await boundShopId() !== shopId) {
        throw new WorkspaceShopError("connectionChanged");
      }
      loadedRefreshToken = conn.refreshToken;
      return { accessToken: decrypt(conn.accessToken), refreshToken: decrypt(conn.refreshToken), expiresAt: conn.expiresAt };
    },
    async save(tokens) {
      if (!loadedRefreshToken) throw new WorkspaceShopError("connectionChanged");
      const refreshToken = encrypt(tokens.refreshToken);
      const result = await prisma.etsyConnection.updateMany({
        where: { id: CONNECTION_ID, shopId, userId, refreshToken: loadedRefreshToken },
        data: { accessToken: encrypt(tokens.accessToken), refreshToken, expiresAt: tokens.expiresAt },
      });
      if (result.count !== 1) throw new WorkspaceShopError("connectionChanged");
      loadedRefreshToken = refreshToken;
    },
  };
}

/** Saklanan baglantiyla gercek istemci; baglanti yoksa EtsyNotConnectedError. */
export async function getEtsy(): Promise<EtsyApi> {
  const { shop, session, system, allShops } = await getBusinessScope();
  if (allShops || !shop) throw new EtsyNotConnectedError("Select a connected Etsy shop to continue.");
  if (shop.source === "managed") {
    if (!session && !system) throw new ShopAccessError("forbidden");
    const store = session ? makeManagedShopTokenStore(session, shop.id) : await jobTokenStore();
    return new RealEtsyApi(store, shop.etsyShopId);
  }
  if (!system && !session?.legacyAccess) throw new ShopAccessError("forbidden");
  const conn = await prisma.etsyConnection.findUnique({ where: { id: CONNECTION_ID } });
  if (!conn) throw new EtsyNotConnectedError();
  if (shop.etsyShopId !== conn.shopId) throw new ShopAccessError("connectionChanged");
  if (!isShopId(conn.shopId)) throw new WorkspaceShopError("noShop");
  const bound = await boundShopId();
  if (bound && bound !== conn.shopId) throw new WorkspaceShopError("shopMismatch");
  const shopId = bound ?? await prisma.$transaction((tx) => claimWorkspaceShop(tx, conn.shopId));
  return new RealEtsyApi(makeDbTokenStore(shopId, conn.userId), shopId);
}

/** Jeton gerektirmeyen acik uclar (Nis bulucu aramasi) icin istemci: jeton istenirse hata verir, magaza kimligi yoktur. */
const noTokenStore: EtsyTokenStore = {
  async load() {
    throw new EtsyNotConnectedError();
  },
  async save() {
    throw new EtsyNotConnectedError();
  },
};
export function getPublicEtsy(): EtsyApi {
  return new RealEtsyApi(noTokenStore, null);
}

/** OAuth callback'te, baglanti henuz kaydedilmemisken kullanilir. */
export function createEphemeralClient(tokens: EtsyTokens, shopId: string | null): EtsyApi {
  let current = tokens;
  return new RealEtsyApi(
    {
      load: async () => current,
      save: async (t) => {
        current = t;
      },
    },
    shopId,
  );
}
