-- First login needs the birth date on file; an Admin reset opens a short
-- No. Reg-only window instead (ADR-0088).
ALTER TABLE "UserAccount" ADD COLUMN "firstLoginWindowUntil" TIMESTAMP(3);
