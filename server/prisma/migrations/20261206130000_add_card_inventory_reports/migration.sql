ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CREDIT_CARD';

CREATE TYPE "InventoryMovementType" AS ENUM ('STOCK_ADDITION', 'STOCK_DEDUCTION', 'SALE', 'MANUAL_ADJUSTMENT');

CREATE TABLE "inventory_stock_movements" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "type" "InventoryMovementType" NOT NULL,
  "quantity" INTEGER NOT NULL,
  "balanceAfter" INTEGER NOT NULL,
  "reason" TEXT,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "inventory_stock_movements_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "inventory_stock_movements"
ADD CONSTRAINT "inventory_stock_movements_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "inventory_stock_movements_productId_createdAt_idx"
ON "inventory_stock_movements"("productId", "createdAt");

ALTER TABLE "day_closings"
ADD COLUMN "openingCash" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "cardCollected" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "cashExpenses" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "upiExpenses" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "cardExpenses" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN "cashRefunds" DECIMAL(12,2) NOT NULL DEFAULT 0;

CREATE TABLE "day_closing_corrections" (
  "id" TEXT NOT NULL,
  "dayClosingId" TEXT NOT NULL,
  "previousCashCount" DECIMAL(12,2) NOT NULL,
  "actualCashCounted" DECIMAL(12,2) NOT NULL,
  "reason" TEXT NOT NULL,
  "correctedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "day_closing_corrections_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "day_closing_corrections"
ADD CONSTRAINT "day_closing_corrections_dayClosingId_fkey"
FOREIGN KEY ("dayClosingId") REFERENCES "day_closings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "day_closing_corrections_dayClosingId_createdAt_idx"
ON "day_closing_corrections"("dayClosingId", "createdAt");
