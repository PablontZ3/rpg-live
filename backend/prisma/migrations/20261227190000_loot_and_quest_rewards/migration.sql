-- Botín pendiente de repartir tras una victoria
ALTER TABLE "combats" ADD COLUMN     "loot" JSONB;

-- Las misiones también pueden dar oro y objetos
ALTER TABLE "quests" ADD COLUMN     "goldReward" INTEGER,
ADD COLUMN     "itemRewards" JSONB;
