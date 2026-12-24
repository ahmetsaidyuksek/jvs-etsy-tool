CREATE TABLE "AuthWorkspaceShopSetting" (
    "workspaceId" TEXT NOT NULL,
    "shopRecordId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    PRIMARY KEY ("workspaceId", "shopRecordId", "key"),
    CONSTRAINT "AuthWorkspaceShopSetting_workspaceId_shopRecordId_fkey" FOREIGN KEY ("workspaceId", "shopRecordId") REFERENCES "AuthWorkspaceShop" ("workspaceId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
