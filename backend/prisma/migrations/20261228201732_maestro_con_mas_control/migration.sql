-- AlterTable
ALTER TABLE "ability_checks" ADD COLUMN     "recipientIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "dice_rolls" ADD COLUMN     "recipientIds" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "game_events" ADD COLUMN     "cancelled" BOOLEAN NOT NULL DEFAULT false;
