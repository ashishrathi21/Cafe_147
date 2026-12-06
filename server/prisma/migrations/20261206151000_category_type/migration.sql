CREATE TYPE "CategoryType" AS ENUM ('FOOD', 'BEVERAGE', 'CIGARETTE', 'OTHER');

ALTER TABLE "categories"
ADD COLUMN "type" "CategoryType" NOT NULL DEFAULT 'OTHER';

ALTER TABLE "day_closings"
ADD COLUMN "otherSales" DECIMAL(12,2) NOT NULL DEFAULT 0;

UPDATE "categories"
SET "type" = CASE
  WHEN LOWER("name") LIKE '%beverage%'
    OR LOWER("name") LIKE '%drink%'
    THEN 'BEVERAGE'::"CategoryType"
  WHEN LOWER("name") LIKE '%cigarette%'
    OR LOWER("name") LIKE '%smoke%'
    OR LOWER("name") LIKE '%tobacco%'
    THEN 'CIGARETTE'::"CategoryType"
  WHEN LOWER("name") LIKE '%food%'
    OR LOWER("name") LIKE '%snack%'
    THEN 'FOOD'::"CategoryType"
  ELSE 'OTHER'::"CategoryType"
END;
