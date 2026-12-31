-- La última derrota de cada campaña, hasta que el máster la resuelve
-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "defeat" JSONB;
