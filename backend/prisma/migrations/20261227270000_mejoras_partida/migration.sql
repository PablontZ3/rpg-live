-- AlterTable
ALTER TABLE "campaign_members" ADD COLUMN     "scene" TEXT;

-- AlterTable
ALTER TABLE "chat_messages" ADD COLUMN     "recipientIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "speaker" TEXT;

-- AlterTable
ALTER TABLE "combat_participants" ADD COLUMN     "cheeredRound" INTEGER,
ADD COLUMN     "damageSinceTurn" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "leftAs" TEXT;

-- AlterTable
ALTER TABLE "combats" ADD COLUMN     "objectives" JSONB;

-- AlterTable
ALTER TABLE "game_events" ADD COLUMN     "recipientIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "votes" JSONB;
