-- Proteger a un compañero y tirada de salvación de los caídos
ALTER TABLE "combat_participants" ADD COLUMN     "guardedById" TEXT,
ADD COLUMN     "deathFailures" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "deathSuccesses" INTEGER NOT NULL DEFAULT 0;
