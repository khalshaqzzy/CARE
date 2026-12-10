-- A password sign-in that fails the new password policy flags the account so
-- the PWA can suggest a change (ADR-0089 §7). Additive and nullable; roll back
-- with: ALTER TABLE "UserAccount" DROP COLUMN "weakPasswordAt";
ALTER TABLE "UserAccount" ADD COLUMN "weakPasswordAt" TIMESTAMP(3);
