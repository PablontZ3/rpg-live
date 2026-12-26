-- La XP de una misión se entrega una sola vez; las ya completadas cuentan como pagadas
ALTER TABLE "quests" ADD COLUMN "rewardGranted" BOOLEAN NOT NULL DEFAULT false;
UPDATE "quests" SET "rewardGranted" = true WHERE "completed" = true;
