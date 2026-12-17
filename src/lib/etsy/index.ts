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

export const CONNECTION_ID = "default";
export const ETSY_SCOPES = [
  "listings_r", ...(ETSY_WRITES_ENABLED ? ["listings_w", "listings_d"] : []),
  "shops_r", "transactions_r", "profile_r",
];

export type ConnectionStatus = {
  connected: boolean;
  shopName: string | null;
  shopId: string | null;
  expiresAt: Date | null;
};

export async function getConnectionStatus(): Promise<ConnectionStatus> {
  const conn = await prisma.etsyConnection.findUnique({ where: { id: CONNECTION_ID } });
  return {
    connected: Boolean(conn),
    shopName: conn?.shopName ?? null,
    shopId: conn?.shopId ?? null,
    expiresAt: conn?.expiresAt ?? null,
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
  await prisma.etsyConnection.upsert({
    where: { id: CONNECTION_ID },
    create: { id: CONNECTION_ID, ...data },
    update: data,
  });
}

export async function deleteConnection(): Promise<void> {
  await prisma.etsyConnection.deleteMany({ where: { id: CONNECTION_ID } });
}

const dbTokenStore: EtsyTokenStore = {
  async load() {
    const conn = await prisma.etsyConnection.findUnique({ where: { id: CONNECTION_ID } });
    if (!conn) throw new EtsyNotConnectedError();
    return {
      accessToken: decrypt(conn.accessToken),
      refreshToken: decrypt(conn.refreshToken),
      expiresAt: conn.expiresAt,
    };
  },
  async save(tokens) {
    await prisma.etsyConnection.update({
      where: { id: CONNECTION_ID },
      data: {
        accessToken: encrypt(tokens.accessToken),
        refreshToken: encrypt(tokens.refreshToken),
        expiresAt: tokens.expiresAt,
      },
    });
  },
};

/** Saklanan baglantiyla gercek istemci; baglanti yoksa EtsyNotConnectedError. */
export async function getEtsy(): Promise<EtsyApi> {
  const conn = await prisma.etsyConnection.findUnique({ where: { id: CONNECTION_ID } });
  if (!conn) throw new EtsyNotConnectedError();
  return new RealEtsyApi(dbTokenStore, conn.shopId);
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
