-- A public management reference is independent of the authentication token.
ALTER TABLE "AuthSession" ADD COLUMN "sessionRef" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN "deviceType" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN "osName" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN "browserName" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN "signInNetwork" TEXT;

UPDATE "AuthSession" SET "sessionRef" = lower(hex(randomblob(16)));
CREATE UNIQUE INDEX "AuthSession_sessionRef_key" ON "AuthSession"("sessionRef");

-- An older Preview instance can still issue sessions during the rollout.
CREATE TRIGGER "AuthSession_legacy_reference" AFTER INSERT ON "AuthSession"
WHEN NEW."sessionRef" IS NULL
BEGIN
  UPDATE "AuthSession" SET "sessionRef" = lower(hex(randomblob(16))) WHERE "tokenHash" = NEW."tokenHash";
END;
