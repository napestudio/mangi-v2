-- CreateEnum
CREATE TYPE "MenuItemType" AS ENUM ('PRODUCT', 'TEXT');

-- AlterTable
ALTER TABLE "MenuItem" ADD COLUMN     "text" TEXT,
ADD COLUMN     "type" "MenuItemType" NOT NULL DEFAULT 'PRODUCT',
ALTER COLUMN "productId" DROP NOT NULL;

