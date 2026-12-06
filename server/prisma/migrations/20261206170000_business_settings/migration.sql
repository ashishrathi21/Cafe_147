CREATE TABLE "business_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "upiId" TEXT,
    "defaultOpeningCash" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_settings_pkey" PRIMARY KEY ("id")
);
