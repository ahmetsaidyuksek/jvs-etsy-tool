-- Optional contact detail only. Never treated as a verified login factor.
ALTER TABLE "AuthAccount" ADD COLUMN "phoneEncrypted" TEXT;
