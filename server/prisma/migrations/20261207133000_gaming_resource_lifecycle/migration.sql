CREATE TYPE "GamingResourceStatus" AS ENUM ('AVAILABLE', 'PLAYING', 'RESERVED', 'MAINTENANCE', 'INACTIVE');

CREATE TYPE "GamingReservationStatus" AS ENUM ('RESERVED', 'CANCELLED', 'STARTED');

ALTER TABLE "gaming_resources"
ADD COLUMN "status" "GamingResourceStatus" NOT NULL DEFAULT 'AVAILABLE';

UPDATE "gaming_resources" AS resource
SET "status" = CASE
  WHEN resource."isActive" = false THEN 'INACTIVE'::"GamingResourceStatus"
  WHEN EXISTS (
    SELECT 1
    FROM "gaming_sessions" AS session
    WHERE session."resourceId" = resource."id"
      AND session."status" = 'ACTIVE'
  ) THEN 'PLAYING'::"GamingResourceStatus"
  ELSE 'AVAILABLE'::"GamingResourceStatus"
END;

CREATE TABLE "gaming_reservations" (
  "id" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "customerName" TEXT NOT NULL,
  "reservedFor" TIMESTAMP(3) NOT NULL,
  "durationMinutes" INTEGER NOT NULL,
  "notes" TEXT,
  "status" "GamingReservationStatus" NOT NULL DEFAULT 'RESERVED',
  "createdById" TEXT NOT NULL,
  "cancelledAt" TIMESTAMP(3),
  "startedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "gaming_reservations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "gaming_resource_maintenances" (
  "id" TEXT NOT NULL,
  "resourceId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "startedById" TEXT NOT NULL,
  "endedById" TEXT,
  CONSTRAINT "gaming_resource_maintenances_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "gaming_sessions"
ADD COLUMN "reservationId" TEXT;

CREATE UNIQUE INDEX "gaming_sessions_reservationId_key"
ON "gaming_sessions"("reservationId");

CREATE INDEX "gaming_reservations_resourceId_status_reservedFor_idx"
ON "gaming_reservations"("resourceId", "status", "reservedFor");

CREATE INDEX "gaming_resource_maintenances_resourceId_endedAt_idx"
ON "gaming_resource_maintenances"("resourceId", "endedAt");

ALTER TABLE "gaming_reservations"
ADD CONSTRAINT "gaming_reservations_resourceId_fkey"
FOREIGN KEY ("resourceId") REFERENCES "gaming_resources"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "gaming_reservations"
ADD CONSTRAINT "gaming_reservations_createdById_fkey"
FOREIGN KEY ("createdById") REFERENCES "users"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gaming_resource_maintenances"
ADD CONSTRAINT "gaming_resource_maintenances_resourceId_fkey"
FOREIGN KEY ("resourceId") REFERENCES "gaming_resources"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "gaming_resource_maintenances"
ADD CONSTRAINT "gaming_resource_maintenances_startedById_fkey"
FOREIGN KEY ("startedById") REFERENCES "users"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "gaming_resource_maintenances"
ADD CONSTRAINT "gaming_resource_maintenances_endedById_fkey"
FOREIGN KEY ("endedById") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "gaming_sessions"
ADD CONSTRAINT "gaming_sessions_reservationId_fkey"
FOREIGN KEY ("reservationId") REFERENCES "gaming_reservations"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
