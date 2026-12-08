-- AlterEnum
ALTER TYPE "BillSource" ADD VALUE 'GROUP_TAB';

-- AlterEnum
ALTER TYPE "CategoryType" ADD VALUE 'SNACK';

-- AlterEnum
ALTER TYPE "InventoryMovementType" ADD VALUE 'DAMAGED';

-- AlterTable
ALTER TABLE "bills" ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "closedById" TEXT,
ADD COLUMN     "tabName" TEXT,
ADD COLUMN     "tableId" TEXT,
ADD COLUMN     "writeOffAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "writeOffReason" TEXT;

-- AlterTable
ALTER TABLE "business_settings" ADD COLUMN     "allowMultipleGroupsPerTable" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "allowOvernightTabs" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "businessAddress" TEXT,
ADD COLUMN     "businessName" TEXT NOT NULL DEFAULT 'Cafe 147',
ADD COLUMN     "businessPhone" TEXT,
ADD COLUMN     "overtimeRoundingMinutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "peakEndTime" TEXT,
ADD COLUMN     "peakHoursEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "peakStartTime" TEXT,
ADD COLUMN     "peakWeekendDays" TEXT NOT NULL DEFAULT 'SAT,SUN',
ADD COLUMN     "qrOrderingEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "rdExtraChargeOn30Min" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "receiptFooter" TEXT,
ADD COLUMN     "staffCanRecordExpenses" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "displayOrder" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "publicOrderEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "day_closings" ADD COLUMN     "discrepancyReason" TEXT,
ADD COLUMN     "reopenReason" TEXT,
ADD COLUMN     "reopenedAt" TIMESTAMP(3),
ADD COLUMN     "reopenedById" TEXT,
ADD COLUMN     "snackSales" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'CLOSED';

-- AlterTable
ALTER TABLE "gaming_sessions" ADD COLUMN     "allottedMinutesSnapshot" INTEGER,
ADD COLUMN     "billId" TEXT,
ADD COLUMN     "controllerCountSnapshot" INTEGER,
ADD COLUMN     "currentGameTitle" TEXT,
ADD COLUMN     "extraChargeReason" TEXT,
ADD COLUMN     "extraChargeTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "extraPlayerChargeSnapshot" DECIMAL(12,2),
ADD COLUMN     "gameSwitchOverrideById" TEXT,
ADD COLUMN     "gameSwitchesCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "maxPlayersSnapshot" INTEGER,
ADD COLUMN     "overtimeIntervalSnapshot" INTEGER,
ADD COLUMN     "overtimeRateSnapshot" DECIMAL(12,2),
ADD COLUMN     "packageId" TEXT,
ADD COLUMN     "packageNameSnapshot" TEXT,
ADD COLUMN     "peakApplied" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resourceId" TEXT;

-- AlterTable
ALTER TABLE "inventory_stock_movements" ADD COLUMN     "supplierNote" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "attachedBillId" TEXT,
ADD COLUMN     "stockDeducted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tableId" TEXT;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "costPrice" DECIMAL(12,2),
ADD COLUMN     "counterOrderEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "imageUrl" TEXT,
ADD COLUMN     "stockTracked" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "cafe_tables" (
    "id" TEXT NOT NULL,
    "tableNumber" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "area" TEXT NOT NULL DEFAULT 'Main Floor',
    "qrEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cafe_tables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaming_resources" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gameType" "GameType" NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gaming_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gaming_packages" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "gameType" "GameType" NOT NULL,
    "name" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "maxPlayers" INTEGER,
    "controllerCount" INTEGER,
    "basePrice" DECIMAL(12,2) NOT NULL,
    "peakPrice" DECIMAL(12,2),
    "extraPlayerCharge" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "extraPlayerApplies" BOOLEAN NOT NULL DEFAULT false,
    "overtimeRatePerInterval" DECIMAL(12,2),
    "overtimeIntervalMinutes" INTEGER,
    "isFrameBased" BOOLEAN NOT NULL DEFAULT false,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gaming_packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cafe_tables_tableNumber_key" ON "cafe_tables"("tableNumber");

-- CreateIndex
CREATE UNIQUE INDEX "cafe_tables_code_key" ON "cafe_tables"("code");

-- CreateIndex
CREATE INDEX "cafe_tables_isActive_qrEnabled_idx" ON "cafe_tables"("isActive", "qrEnabled");

-- CreateIndex
CREATE UNIQUE INDEX "gaming_resources_name_key" ON "gaming_resources"("name");

-- CreateIndex
CREATE INDEX "gaming_resources_gameType_isActive_idx" ON "gaming_resources"("gameType", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "gaming_packages_code_key" ON "gaming_packages"("code");

-- CreateIndex
CREATE INDEX "gaming_packages_gameType_isActive_displayOrder_idx" ON "gaming_packages"("gameType", "isActive", "displayOrder");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_createdAt_idx" ON "audit_logs"("entityType", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_actorId_createdAt_idx" ON "audit_logs"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "bills_tableId_idx" ON "bills"("tableId");

-- CreateIndex
CREATE INDEX "gaming_sessions_billId_idx" ON "gaming_sessions"("billId");

-- CreateIndex
CREATE INDEX "orders_tableId_idx" ON "orders"("tableId");

-- CreateIndex
CREATE INDEX "orders_attachedBillId_idx" ON "orders"("attachedBillId");

-- AddForeignKey
ALTER TABLE "gaming_sessions" ADD CONSTRAINT "gaming_sessions_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "gaming_resources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaming_sessions" ADD CONSTRAINT "gaming_sessions_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "gaming_packages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gaming_sessions" ADD CONSTRAINT "gaming_sessions_billId_fkey" FOREIGN KEY ("billId") REFERENCES "bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bills" ADD CONSTRAINT "bills_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "cafe_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "cafe_tables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_attachedBillId_fkey" FOREIGN KEY ("attachedBillId") REFERENCES "bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
