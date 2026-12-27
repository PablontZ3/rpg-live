-- Combates entre jugadores: reglas elegidas por el máster, equipo de cada uno y lo que tenía al empezar
ALTER TABLE "combats" ADD COLUMN     "pvp" JSONB;
ALTER TABLE "combat_participants" ADD COLUMN     "startHp" INTEGER,
ADD COLUMN     "startMp" INTEGER,
ADD COLUMN     "team" INTEGER;
