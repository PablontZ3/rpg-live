-- Para continuar un combate si el servidor se para a mitad de un turno
ALTER TABLE "combats" ADD COLUMN     "turnStarted" BOOLEAN NOT NULL DEFAULT false;
-- En los que ya estaban en curso, el turno actual ya había empezado
UPDATE "combats" SET "turnStarted" = true WHERE "status" = 'ACTIVE';

-- Para recordar quién faltaba al reiniciar el servidor
ALTER TABLE "campaign_members" ADD COLUMN     "leftAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP;
