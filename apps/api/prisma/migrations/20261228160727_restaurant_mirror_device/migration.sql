-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'OFFLINE_DEVICE_REGISTERED';
ALTER TYPE "AuditAction" ADD VALUE 'OFFLINE_DEVICE_UNREGISTERED';
ALTER TYPE "AuditAction" ADD VALUE 'OFFLINE_SYNC_UPLOADED';

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "mirrorDeviceId" TEXT,
ADD COLUMN     "mirrorEnabledAt" TIMESTAMP(3);

