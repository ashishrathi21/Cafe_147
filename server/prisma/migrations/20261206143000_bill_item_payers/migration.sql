ALTER TABLE "bill_items"
ADD COLUMN "billPayerId" TEXT;

ALTER TABLE "gaming_players"
ADD COLUMN "billPayerId" TEXT;

CREATE UNIQUE INDEX "gaming_players_billPayerId_key"
ON "gaming_players"("billPayerId");

ALTER TABLE "gaming_players"
ADD CONSTRAINT "gaming_players_billPayerId_fkey"
FOREIGN KEY ("billPayerId") REFERENCES "bill_payers"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "bill_item_payer_shares" (
  "id" TEXT NOT NULL,
  "billItemId" TEXT NOT NULL,
  "billPayerId" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  CONSTRAINT "bill_item_payer_shares_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "bill_item_payer_shares_billItemId_billPayerId_key"
ON "bill_item_payer_shares"("billItemId", "billPayerId");

CREATE INDEX "bill_item_payer_shares_billPayerId_idx"
ON "bill_item_payer_shares"("billPayerId");

CREATE INDEX "bill_items_billPayerId_idx"
ON "bill_items"("billPayerId");

ALTER TABLE "bill_items"
ADD CONSTRAINT "bill_items_billPayerId_fkey"
FOREIGN KEY ("billPayerId") REFERENCES "bill_payers"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "bill_item_payer_shares"
ADD CONSTRAINT "bill_item_payer_shares_billItemId_fkey"
FOREIGN KEY ("billItemId") REFERENCES "bill_items"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "bill_item_payer_shares"
ADD CONSTRAINT "bill_item_payer_shares_billPayerId_fkey"
FOREIGN KEY ("billPayerId") REFERENCES "bill_payers"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

WITH ranked AS (
  SELECT
    i."id" AS "itemId",
    i."lineTotal",
    p."id" AS "payerId",
    p."allocated",
    ROW_NUMBER() OVER (PARTITION BY i."id" ORDER BY p."createdAt", p."id") AS "payerRank",
    COUNT(*) OVER (PARTITION BY i."id") AS "payerCount",
    SUM(p."allocated") OVER (PARTITION BY i."id") AS "totalAllocated"
  FROM "bill_items" i
  JOIN "bill_payers" p ON p."billId" = i."billId"
),
shares AS (
  SELECT
    "itemId",
    "lineTotal",
    "payerId",
    "payerRank",
    "payerCount",
    CASE
      WHEN "totalAllocated" > 0 THEN "allocated" / "totalAllocated"
      ELSE 1.0 / "payerCount"
    END AS "ratio"
  FROM ranked
)
UPDATE "bill_items" i
SET "billPayerId" = shares."payerId"
FROM shares
WHERE shares."itemId" = i."id" AND shares."payerCount" = 1;

WITH ranked AS (
  SELECT
    i."id" AS "itemId",
    i."lineTotal",
    p."id" AS "payerId",
    p."allocated",
    ROW_NUMBER() OVER (PARTITION BY i."id" ORDER BY p."createdAt", p."id") AS "payerRank",
    COUNT(*) OVER (PARTITION BY i."id") AS "payerCount",
    SUM(p."allocated") OVER (PARTITION BY i."id") AS "totalAllocated"
  FROM "bill_items" i
  JOIN "bill_payers" p ON p."billId" = i."billId"
),
ratios AS (
  SELECT
    *,
    CASE
      WHEN "totalAllocated" > 0 THEN "allocated" / "totalAllocated"
      ELSE 1.0 / "payerCount"
    END AS "ratio"
  FROM ranked
),
amounts AS (
  SELECT
    "itemId",
    "payerId",
    CASE
      WHEN "payerRank" = "payerCount" THEN
        "lineTotal" - COALESCE(
          SUM(ROUND("lineTotal" * "ratio", 2)) OVER (
            PARTITION BY "itemId"
            ORDER BY "payerRank"
            ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
          ),
          0
        )
      ELSE ROUND("lineTotal" * "ratio", 2)
    END AS "amount"
  FROM ratios
  WHERE "payerCount" > 1
)
INSERT INTO "bill_item_payer_shares" ("id", "billItemId", "billPayerId", "amount")
SELECT
  'legacy-share-' || md5("itemId" || ':' || "payerId"),
  "itemId",
  "payerId",
  "amount"
FROM amounts;
