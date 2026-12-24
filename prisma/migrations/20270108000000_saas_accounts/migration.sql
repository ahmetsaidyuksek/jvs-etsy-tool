-- Independent accounts and workspaces. Existing catalog, shop and design data
-- remains in the protected legacy owner workspace; no business records change.
ALTER TABLE "AuthAccount" ADD COLUMN "displayName" TEXT;
ALTER TABLE "AuthAccount" ADD COLUMN "emailVerifiedAt" DATETIME;
ALTER TABLE "AuthSession" ADD COLUMN "workspaceId" TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX "AuthSession_workspaceId_idx" ON "AuthSession"("workspaceId");
CREATE TABLE "AuthWorkspace" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" DATETIME NOT NULL
);
CREATE TABLE "AuthMembership" (
  "accountId" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'owner',
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("accountId","workspaceId"),
  CONSTRAINT "AuthMembership_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "AuthAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AuthMembership_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "AuthWorkspace"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "AuthMembership_workspaceId_idx" ON "AuthMembership"("workspaceId");
-- Preserve an already-created owner account and bind its existing data.
INSERT INTO "AuthWorkspace" ("id","name","updatedAt") VALUES ('owner','Existing workspace',CURRENT_TIMESTAMP);
INSERT INTO "AuthMembership" ("accountId","workspaceId","role") SELECT id,'owner','owner' FROM "AuthAccount" WHERE id='owner';
