-- Pone las migraciones al día con schema.prisma: estos cambios se aplicaron en su
-- momento con `prisma db push` y nunca tuvieron migración.
-- Usa IF NOT EXISTS para que no falle en una base que ya los tenga.

-- AlterTable
ALTER TABLE "character_skills" ADD COLUMN IF NOT EXISTS "rank" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "characters" ADD COLUMN IF NOT EXISTS "skillPoints" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "combat_participants" ADD COLUMN IF NOT EXISTS "currentHp" INTEGER,
ADD COLUMN IF NOT EXISTS "maxHp" INTEGER,
ADD COLUMN IF NOT EXISTS "posX" INTEGER,
ADD COLUMN IF NOT EXISTS "posY" INTEGER;

-- AlterTable
ALTER TABLE "quests" ADD COLUMN IF NOT EXISTS "selectedPlayers" TEXT[],
ADD COLUMN IF NOT EXISTS "xpReward" INTEGER;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "campaigns_masterId_idx" ON "campaigns"("masterId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "campaigns_status_idx" ON "campaigns"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "campaigns_visibility_isOpen_status_idx" ON "campaigns"("visibility", "isOpen", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "characters_ownerId_idx" ON "characters"("ownerId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "characters_isAlive_idx" ON "characters"("isAlive");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "combats_campaignId_status_idx" ON "combats"("campaignId", "status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "inventory_items_characterId_idx" ON "inventory_items"("characterId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "inventory_items_characterId_equippedSlot_idx" ON "inventory_items"("characterId", "equippedSlot");

