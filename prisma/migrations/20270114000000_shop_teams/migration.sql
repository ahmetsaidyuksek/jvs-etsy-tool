ALTER TABLE "Listing" ADD COLUMN "etsySectionOverride" TEXT;
-- AlterTable
ALTER TABLE "AuthSession" ADD COLUMN "mfaVerifiedAt" DATETIME;

-- AlterTable
ALTER TABLE "AuthMembership" ADD COLUMN "suspendedAt" DATETIME;

-- CreateTable
CREATE TABLE "AuthAuthenticator" (
    "accountId" TEXT NOT NULL PRIMARY KEY,
    "secret" TEXT NOT NULL,
    "lastStep" BIGINT NOT NULL,
    "recoveryHashes" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuthAuthenticator_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AuthAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuthChallenge" (
    "tokenHash" TEXT NOT NULL PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "accountVersion" INTEGER NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "next" TEXT NOT NULL,
    "pendingSecret" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    CONSTRAINT "AuthChallenge_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AuthAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TeamAssignment" (
    "accountId" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "shopRecordId" TEXT NOT NULL,
    "roleId" TEXT,
    "overrides" TEXT NOT NULL,
    "expiresAt" DATETIME,

    PRIMARY KEY ("accountId", "workspaceId", "shopRecordId"),
    CONSTRAINT "TeamAssignment_accountId_workspaceId_fkey" FOREIGN KEY ("accountId", "workspaceId") REFERENCES "AuthMembership" ("accountId", "workspaceId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TeamAssignment_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "TeamRole" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TeamRole" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "permissions" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "TeamInvitation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "TeamEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "shopRecordId" TEXT,
    "action" TEXT NOT NULL,
    "result" TEXT NOT NULL DEFAULT 'ok',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ShopGroup" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shopIds" TEXT NOT NULL DEFAULT '[]'
);

-- CreateTable
CREATE TABLE "ResourceGrant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "target" TEXT NOT NULL
);

ALTER TABLE "ListingProfile" ADD COLUMN "homeShopId" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Section" ADD COLUMN "homeShopId" TEXT NOT NULL DEFAULT '';
CREATE INDEX "Section_workspaceId_homeShopId_idx" ON "Section"("workspaceId", "homeShopId");
ALTER TABLE "LibraryMockup" ADD COLUMN "homeShopId" TEXT NOT NULL DEFAULT '';
CREATE INDEX "LibraryMockup_workspaceId_homeShopId_idx" ON "LibraryMockup"("workspaceId", "homeShopId");
CREATE UNIQUE INDEX "ListingProfile_workspaceId_homeShopId_name_key" ON "ListingProfile"("workspaceId","homeShopId","name");
CREATE UNIQUE INDEX "Section_workspaceId_homeShopId_name_key" ON "Section"("workspaceId","homeShopId","name");
DROP INDEX IF EXISTS "ListingProfile_workspaceId_name_key";
DROP INDEX IF EXISTS "Section_workspaceId_name_key";
CREATE INDEX "ListingProfile_workspaceId_homeShopId_idx" ON "ListingProfile"("workspaceId", "homeShopId");

-- CreateIndex
CREATE INDEX "AuthChallenge_expiresAt_idx" ON "AuthChallenge"("expiresAt");

-- CreateIndex
CREATE INDEX "AuthChallenge_accountId_idx" ON "AuthChallenge"("accountId");

-- CreateIndex
CREATE INDEX "TeamAssignment_workspaceId_shopRecordId_idx" ON "TeamAssignment"("workspaceId", "shopRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamRole_workspaceId_name_key" ON "TeamRole"("workspaceId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "TeamInvitation_tokenHash_key" ON "TeamInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "TeamInvitation_workspaceId_email_status_idx" ON "TeamInvitation"("workspaceId", "email", "status");

-- CreateIndex
CREATE INDEX "TeamEvent_workspaceId_createdAt_idx" ON "TeamEvent"("workspaceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShopGroup_workspaceId_name_key" ON "ShopGroup"("workspaceId", "name");

-- CreateIndex
CREATE INDEX "ResourceGrant_workspaceId_target_idx" ON "ResourceGrant"("workspaceId", "target");

-- CreateIndex
CREATE UNIQUE INDEX "ResourceGrant_workspaceId_kind_resourceId_target_key" ON "ResourceGrant"("workspaceId", "kind", "resourceId", "target");
