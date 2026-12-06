CREATE TYPE "GamingPricingMode" AS ENUM ('TIME_BASED', 'FIXED');

ALTER TABLE "gaming_pricing_rules"
ADD COLUMN "pricingMode" "GamingPricingMode" NOT NULL DEFAULT 'TIME_BASED',
ADD COLUMN "ratePerInterval" DECIMAL(12,4),
ADD COLUMN "billingIntervalMinutes" INTEGER,
ADD COLUMN "fixedPrice" DECIMAL(12,2),
ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "gaming_pricing_rules"
ALTER COLUMN "minimumCharge" DROP NOT NULL,
ALTER COLUMN "minimumCharge" DROP DEFAULT;

UPDATE "gaming_pricing_rules"
SET
  "ratePerInterval" = "ratePerMinute",
  "billingIntervalMinutes" = 1,
  "minimumCharge" = NULLIF("minimumCharge", 0),
  "isDemo" = true,
  "isActive" = false;

ALTER TABLE "gaming_pricing_rules"
ALTER COLUMN "isActive" SET DEFAULT false,
DROP COLUMN "ratePerMinute",
DROP COLUMN "minimumMinutes",
DROP COLUMN "billingIncrement",
ADD CONSTRAINT "gaming_pricing_rules_minimumCharge_nonnegative"
  CHECK ("minimumCharge" IS NULL OR "minimumCharge" >= 0),
ADD CONSTRAINT "gaming_pricing_rules_valid_pricing_mode"
  CHECK (
    (
      "pricingMode" = 'TIME_BASED'
      AND "ratePerInterval" IS NOT NULL
      AND "ratePerInterval" > 0
      AND "billingIntervalMinutes" IS NOT NULL
      AND "billingIntervalMinutes" IN (1, 30, 60)
      AND "fixedPrice" IS NULL
    )
    OR (
      "pricingMode" = 'FIXED'
      AND "fixedPrice" IS NOT NULL
      AND "fixedPrice" > 0
      AND "ratePerInterval" IS NULL
      AND "billingIntervalMinutes" IS NULL
      AND "minimumCharge" IS NULL
    )
  );

ALTER TABLE "gaming_sessions"
ADD COLUMN "pricingModeSnapshot" "GamingPricingMode",
ADD COLUMN "ratePerIntervalSnapshot" DECIMAL(12,4),
ADD COLUMN "billingIntervalMinutesSnapshot" INTEGER,
ADD COLUMN "fixedPriceSnapshot" DECIMAL(12,2);

ALTER TABLE "gaming_sessions"
ALTER COLUMN "minimumChargeSnapshot" DROP NOT NULL,
ALTER COLUMN "minimumChargeSnapshot" DROP DEFAULT;

UPDATE "gaming_sessions"
SET
  "pricingModeSnapshot" = 'TIME_BASED',
  "ratePerIntervalSnapshot" = "ratePerMinuteSnapshot" * "billingIncrementSnapshot",
  "billingIntervalMinutesSnapshot" = "billingIncrementSnapshot",
  "minimumChargeSnapshot" = NULLIF("minimumChargeSnapshot", 0),
  "fixedPriceSnapshot" = NULL;

ALTER TABLE "gaming_sessions"
ALTER COLUMN "pricingModeSnapshot" SET NOT NULL,
DROP COLUMN "ratePerMinuteSnapshot",
DROP COLUMN "billingIncrementSnapshot",
ADD CONSTRAINT "gaming_sessions_valid_pricing_snapshot"
  CHECK (
    (
      "pricingModeSnapshot" = 'TIME_BASED'
      AND "ratePerIntervalSnapshot" IS NOT NULL
      AND "ratePerIntervalSnapshot" > 0
      AND "billingIntervalMinutesSnapshot" IS NOT NULL
      AND "billingIntervalMinutesSnapshot" > 0
      AND ("minimumChargeSnapshot" IS NULL OR "minimumChargeSnapshot" >= 0)
      AND "fixedPriceSnapshot" IS NULL
    )
    OR (
      "pricingModeSnapshot" = 'FIXED'
      AND "fixedPriceSnapshot" IS NOT NULL
      AND "fixedPriceSnapshot" > 0
      AND "ratePerIntervalSnapshot" IS NULL
      AND "billingIntervalMinutesSnapshot" IS NULL
      AND "minimumChargeSnapshot" IS NULL
    )
  );

WITH "gaming_line_adjustments" AS (
  SELECT
    item."id",
    item."billId",
    item."createdAt",
    ROUND(item."lineTotal" - item."quantity" * item."unitPrice", 2) AS "amount"
  FROM "bill_items" AS item
  INNER JOIN "bills" AS bill ON bill."id" = item."billId"
  WHERE bill."gamingSessionId" IS NOT NULL
    AND item."type" = 'GAMING'
    AND ROUND(item."lineTotal" - item."quantity" * item."unitPrice", 2) <> 0
)
INSERT INTO "bill_items" (
  "id",
  "billId",
  "type",
  "productId",
  "description",
  "quantity",
  "unitPrice",
  "lineTotal",
  "createdAt"
)
SELECT
  MD5('gaming-line-adjustment:' || "id"),
  "billId",
  'GAMING',
  NULL,
  'Minimum / rounding adjustment',
  1,
  "amount",
  "amount",
  "createdAt"
FROM "gaming_line_adjustments";
