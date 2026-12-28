-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'OFFLINE_MODE_ENABLED';
ALTER TYPE "AuditAction" ADD VALUE 'OFFLINE_MODE_DISABLED';
ALTER TYPE "AuditAction" ADD VALUE 'OFFLINE_FORCE_RELEASED';

-- AlterTable
ALTER TABLE "Restaurant" ADD COLUMN     "lastOfflineSyncAt" TIMESTAMP(3),
ADD COLUMN     "offlineByUserId" TEXT,
ADD COLUMN     "offlineDeviceId" TEXT,
ADD COLUMN     "offlineSince" TIMESTAMP(3);

