-- AlterTable
ALTER TABLE "npc_instances" ADD COLUMN     "maxHp" INTEGER;

-- Los que ya existían: la mayor vida que se les conoce, por si ahora están heridos o caídos
UPDATE "npc_instances" n
SET "maxHp" = NULLIF(GREATEST(n."currentHp", COALESCE((SELECT MAX(p."maxHp") FROM "combat_participants" p WHERE p."npcId" = n."id"), 0)), 0)
WHERE n."currentHp" IS NOT NULL;
