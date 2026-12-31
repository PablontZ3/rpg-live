-- Dónde está el grupo en el mapa del mundo, y dónde fue cada combate. null = sin colocar, como las campañas que ya hay
ALTER TABLE "campaigns" ADD COLUMN "worldX" DOUBLE PRECISION, ADD COLUMN "worldY" DOUBLE PRECISION, ADD COLUMN "worldZ" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "combats" ADD COLUMN "worldX" DOUBLE PRECISION, ADD COLUMN "worldY" DOUBLE PRECISION, ADD COLUMN "worldZ" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "mapZone" TEXT, ADD COLUMN "mapPlace" TEXT;
