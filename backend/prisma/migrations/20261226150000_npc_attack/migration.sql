-- Ataque de los NPC: dados de daño (null = desarmado) y puntería
ALTER TABLE "npc_instances" ADD COLUMN     "accuracy" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "weaponDamage" TEXT;
