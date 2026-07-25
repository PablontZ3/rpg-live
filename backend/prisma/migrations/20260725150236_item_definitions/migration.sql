/*
  Warnings:

  - You are about to drop the column `customDescription` on the `inventory_items` table. All the data in the column will be lost.
  - You are about to drop the column `customName` on the `inventory_items` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "inventory_items" DROP COLUMN "customDescription",
DROP COLUMN "customName",
ADD COLUMN     "definition" JSONB;
