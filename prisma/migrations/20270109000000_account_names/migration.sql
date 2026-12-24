-- Add independently editable names. Existing displayName remains a safe fallback.
ALTER TABLE "AuthAccount" ADD COLUMN "firstName" TEXT;
ALTER TABLE "AuthAccount" ADD COLUMN "lastName" TEXT;
