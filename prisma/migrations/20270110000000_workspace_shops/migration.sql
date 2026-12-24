-- Additive registry; old credentials and business rows stay in the existing owner workspace.
CREATE TABLE "AuthWorkspaceShop" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "workspaceId" TEXT NOT NULL,
  "etsyShopId" TEXT NOT NULL,
  "name" TEXT,
  "etsyUserId" TEXT,
  "source" TEXT NOT NULL DEFAULT 'managed',
  "archivedAt" DATETIME,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AuthWorkspaceShop_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "AuthWorkspace"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AuthWorkspaceShop_etsyShopId_key" ON "AuthWorkspaceShop"("etsyShopId");
CREATE UNIQUE INDEX "AuthWorkspaceShop_workspaceId_id_key" ON "AuthWorkspaceShop"("workspaceId","id");
CREATE INDEX "AuthWorkspaceShop_workspaceId_archivedAt_idx" ON "AuthWorkspaceShop"("workspaceId","archivedAt");
CREATE TABLE "AuthWorkspaceShopCredential" (
  "shopRecordId" TEXT NOT NULL PRIMARY KEY,
  "accessToken" TEXT NOT NULL,
  "refreshToken" TEXT NOT NULL,
  "expiresAt" DATETIME NOT NULL,
  "scopes" TEXT NOT NULL,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "AuthWorkspaceShopCredential_shopRecordId_fkey" FOREIGN KEY ("shopRecordId") REFERENCES "AuthWorkspaceShop"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
-- Seed metadata only for the already trusted legacy identity. Never duplicate tokens.
INSERT INTO "AuthWorkspaceShop" ("id","workspaceId","etsyShopId","name","etsyUserId","source","updatedAt")
SELECT 'legacy:' || c."shopId",'owner',c."shopId",c."shopName",c."userId",'legacy',CURRENT_TIMESTAMP
FROM "EtsyConnection" c
WHERE c."id"='default' AND c."shopId" IS NOT NULL
AND length(c."shopId") BETWEEN 1 AND 19 AND substr(c."shopId",1,1) BETWEEN '1' AND '9'
AND c."shopId" NOT GLOB '*[^0-9]*'
AND NOT EXISTS (SELECT 1 FROM "Setting" s WHERE s."key"='workspace:owner:etsy_shop_id' AND s."value"<>c."shopId");
-- A previously disconnected bound shop is archived; ambiguous identities remain untouched.
INSERT INTO "AuthWorkspaceShop" ("id","workspaceId","etsyShopId","source","archivedAt","updatedAt")
SELECT 'legacy:' || s."value",'owner',s."value",'legacy',CURRENT_TIMESTAMP,CURRENT_TIMESTAMP
FROM "Setting" s WHERE s."key"='workspace:owner:etsy_shop_id'
AND length(s."value") BETWEEN 1 AND 19 AND substr(s."value",1,1) BETWEEN '1' AND '9'
AND s."value" NOT GLOB '*[^0-9]*'
AND NOT EXISTS (SELECT 1 FROM "EtsyConnection" c WHERE c."id"='default');
