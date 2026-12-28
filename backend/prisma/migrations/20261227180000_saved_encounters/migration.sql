-- Encuentros que un máster guarda para repetirlos en cualquiera de sus campañas
CREATE TABLE "saved_encounters" (
    "id" TEXT NOT NULL,
    "masterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enemies" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_encounters_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "saved_encounters_masterId_name_key" ON "saved_encounters"("masterId", "name");

ALTER TABLE "saved_encounters" ADD CONSTRAINT "saved_encounters_masterId_fkey" FOREIGN KEY ("masterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
