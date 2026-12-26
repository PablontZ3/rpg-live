-- AlterTable
ALTER TABLE "combat_participants" ADD COLUMN     "isAlly" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isSummon" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "summonTurnsLeft" INTEGER;
