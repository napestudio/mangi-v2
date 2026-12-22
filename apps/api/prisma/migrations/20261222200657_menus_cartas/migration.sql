-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'MENU_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'MENU_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'MENU_DELETED';

-- DropForeignKey
ALTER TABLE "MenuItem" DROP CONSTRAINT "MenuItem_groupId_fkey";

-- DropForeignKey
ALTER TABLE "MenuItem" DROP CONSTRAINT "MenuItem_productId_fkey";

-- DropForeignKey
ALTER TABLE "MenuItemGroup" DROP CONSTRAINT "MenuItemGroup_sectionId_fkey";

-- AlterTable
ALTER TABLE "Menu" DROP COLUMN "isPublic",
ADD COLUMN     "slug" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "MenuItem" DROP COLUMN "groupId";

-- DropTable
DROP TABLE "MenuItemGroup";

-- CreateIndex
CREATE UNIQUE INDEX "Menu_restaurantId_slug_key" ON "Menu"("restaurantId", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "MenuItem_sectionId_productId_key" ON "MenuItem"("sectionId", "productId");

-- AddForeignKey
ALTER TABLE "MenuItem" ADD CONSTRAINT "MenuItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

