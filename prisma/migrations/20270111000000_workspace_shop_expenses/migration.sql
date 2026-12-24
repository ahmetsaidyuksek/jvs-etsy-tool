-- Add private workspace/shop-scoped expense totals; no existing records are changed.
CREATE TABLE "AuthWorkspaceShopExpense" (
  "workspaceId" TEXT NOT NULL,
  "shopRecordId" TEXT NOT NULL,
  "from" TEXT NOT NULL,
  "to" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "etsyFees" BIGINT NOT NULL,
  "production" BIGINT NOT NULL,
  "shipping" BIGINT NOT NULL,
  "ads" BIGINT NOT NULL,
  "other" BIGINT NOT NULL,
  "updatedAt" DATETIME NOT NULL,
  PRIMARY KEY ("workspaceId","shopRecordId","from","to","currency"),
  CONSTRAINT "AuthWorkspaceShopExpense_workspaceId_shopRecordId_fkey" FOREIGN KEY ("workspaceId","shopRecordId") REFERENCES "AuthWorkspaceShop"("workspaceId","id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AuthWorkspaceShopExpense_workspaceId_from_to_idx" ON "AuthWorkspaceShopExpense"("workspaceId","from","to");
