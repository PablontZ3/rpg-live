-- AlterTable
ALTER TABLE "inventory_items" ADD COLUMN     "customDescription" TEXT,
ADD COLUMN     "customName" TEXT,
ALTER COLUMN "itemId" DROP NOT NULL;
