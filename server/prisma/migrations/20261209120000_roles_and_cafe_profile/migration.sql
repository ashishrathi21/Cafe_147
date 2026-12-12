-- Replace the two-value UserRole enum with cafe positions.
-- Existing rows are migrated: ADMIN -> OWNER, STAFF -> FRONT_DESK.
BEGIN;
CREATE TYPE "UserRole_new" AS ENUM ('OWNER', 'MANAGER', 'FRONT_DESK', 'WAITER', 'KITCHEN_STAFF');
ALTER TABLE "users" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "users" ALTER COLUMN "role" TYPE "UserRole_new" USING (
  CASE "role"::text
    WHEN 'ADMIN' THEN 'OWNER'
    WHEN 'STAFF' THEN 'FRONT_DESK'
    ELSE "role"::text
  END
)::"UserRole_new";
ALTER TYPE "UserRole" RENAME TO "UserRole_old";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";
DROP TYPE "UserRole_old";
ALTER TABLE "users" ALTER COLUMN "role" SET DEFAULT 'FRONT_DESK';
COMMIT;

-- Cafe profile + taxes & fees fields.
ALTER TABLE "business_settings"
  ADD COLUMN "cafeTagline" TEXT,
  ADD COLUMN "businessCity" TEXT,
  ADD COLUMN "businessEmail" TEXT,
  ADD COLUMN "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "serviceChargeRate" DECIMAL(5,2) NOT NULL DEFAULT 0;
