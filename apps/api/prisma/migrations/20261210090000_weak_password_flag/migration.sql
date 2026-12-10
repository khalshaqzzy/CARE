-- A password sign-in that fails the new password policy flags the account so
-- the PWA can suggest a change (ADR-0089 §7). Additive and nullable; to roll
-- back, remove the weakPasswordAt column from UserAccount.
ALTER TABLE "UserAccount" ADD COLUMN "weakPasswordAt" TIMESTAMP(3);
