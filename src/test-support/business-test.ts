import "./server-only-stub";
import { test as nodeTest, beforeEach as nodeBeforeEach, type TestContext } from "node:test";
import { runWithTestScope, type BusinessScope } from "../lib/business-scope";

const shop = { id: "scratch-shop", source: "legacy", etsyShopId: "9", name: "Scratch" };
const scope: BusinessScope = {
  workspaceId: "owner", accountId: "owner", system: false,
  session: {
    sub: "owner", accountId: "owner", workspaceId: "owner", workspaceName: "Scratch",
    role: "owner", email: "owner@example.invalid", displayName: null, firstName: "Test", lastName: "Owner",
    emailVerified: true, googleEmail: null, googleLinked: false, hasPassword: true,
    version: 1, tokenHash: "fixture", method: "password", createdAt: new Date(), legacyAccess: true,
  },
  shopRecordId: shop.id, shop, allShops: false, activeIds: [shop.id],
};

export async function seedBusinessScope(selectedShop = shop) {
  const { platformPrisma } = await import("../lib/db");
  await platformPrisma.authAccount.create({
    data: { id: "owner", email: "owner@example.invalid", passwordHash: "fixture",
      emailVerifiedAt: new Date(),
      sessions: { create: { tokenHash: "fixture", workspaceId: "owner", accountVersion: 1,
        method: "password", expiresAt: new Date(Date.now() + 3_600_000) } },
      memberships: { create: { workspaceId: "owner" } } },
  });
  await platformPrisma.authWorkspaceShop.create({ data: { ...selectedShop, workspaceId: "owner" } });
}

export function businessTest(name: string, work: (ctx: TestContext) => void | Promise<void>) {
  return nodeTest(name, ctx => runWithTestScope(scope, () => work(ctx)));
}

export function businessBeforeEach(work: () => Promise<void>) {
  nodeBeforeEach(() => runWithTestScope(scope, work));
}

export function inBusinessScope<T>(work: () => T, selectedShop = shop) {
  if (selectedShop !== shop) {
    return runWithTestScope({ ...scope, shop: selectedShop, shopRecordId: selectedShop.id, activeIds: [selectedShop.id] }, work);
  }
  return runWithTestScope(scope, work);
}
